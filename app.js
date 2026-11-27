// 1) Paste your Supabase project URL and anon/public key below.
const SUPABASE_URL = "https://jgqcbsmyodjuwddhgona.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_zXi9rHgFwGcBh6_QQwzJDA_mys2FXU8";
const db = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  {
    auth: {
      storage: window.sessionStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  }
);

const $ = (id) => document.getElementById(id);
let mode = "login", user = null, profile = null, activeFriend = null;
let messageChannel = null, callChannel = null, pc = null, localStream = null;
let callPeer = null, callId = null, callInitiator = false, pendingCandidates = [];
let muted = false, cameraOff = false;

function toast(text){const el=$("toast");el.textContent=text;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2600)}
function initials(s){return (s||"?").slice(0,1).toUpperCase()}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function setAuthMessage(t){$("authMessage").textContent=t}
function setMode(m){mode=m;$("loginTab").classList.toggle("active",m==="login");$("signupTab").classList.toggle("active",m==="signup");$("usernameLabel").classList.toggle("hidden",m!=="signup");$("authSubmit").textContent=m==="login"?"Log in":"Create account";$("password").autocomplete=m==="login"?"current-password":"new-password";setAuthMessage("")}
$("loginTab").onclick=()=>setMode("login");$("signupTab").onclick=()=>setMode("signup");

$("authForm").addEventListener("submit",async e=>{
 e.preventDefault();setAuthMessage("");
 if(SUPABASE_URL.startsWith("YOUR_")){setAuthMessage("Add your Supabase URL and anon key in app.js first.");return}
 const email=$("email").value.trim(),password=$("password").value,username=$("username").value.trim().toLowerCase();
 $("authSubmit").disabled=true;
 try{
  if(mode==="signup"){
   if(!/^[a-z0-9_]{3,20}$/.test(username))throw Error("Username must be 3–20 characters: letters, numbers, underscores.");
   const {data,error}=await db.auth.signUp({email,password,options:{data:{username}}});if(error)throw error;
   if(!data.session){setAuthMessage("Check your email to confirm your account, then log in.");return}
  }else{const {error}=await db.auth.signInWithPassword({email,password});if(error)throw error}
 }catch(err){setAuthMessage(err.message||"Something went wrong.")}
 finally{$("authSubmit").disabled=false}
});

async function startApp(sessionUser){
 user=sessionUser;
 const {data,error}=await db.from("profiles").select("id,username").eq("id",user.id).single();
 if(error||!data){toast("Profile not ready. Try refreshing.");return}
 profile=data;$("authView").classList.add("hidden");$("appView").classList.remove("hidden");
 $("myName").textContent="@"+profile.username;$("myAvatar").textContent=initials(profile.username);
 await loadFriends();await loadRequests();
}
async function logout(){await db.auth.signOut();location.reload()}
$("logoutBtn").onclick=logout;
db.auth.onAuthStateChange((event, session) => {
  if (session?.user) {
    setTimeout(() => {
      if (!user) startApp(session.user);
    }, 0);
  } else {
    user = null;
  }
});
(async()=>{const {data}=await db.auth.getSession();if(data.session)await startApp(data.session.user)})();

async function loadFriends(){
 const {data,error}=await db.from("friendships").select("friend_id,profiles!friendships_friend_id_fkey(id,username)").eq("user_id",user.id);
 if(error){console.error(error);return}
 const list=$("friendsList");list.innerHTML="";
 if(!data?.length){list.innerHTML='<p class="muted pad">No friends yet. Tap + Add.</p>';return}
 data.forEach(row=>{const p=row.profiles;if(!p)return;const b=document.createElement("button");b.className="friend-item"+(activeFriend?.id===p.id?" selected":"");b.innerHTML=`<span class="avatar">${initials(p.username)}</span><span><strong>@${escapeHtml(p.username)}</strong><small>Open conversation</small></span>`;b.onclick=()=>openChat(p);list.appendChild(b)})
}
async function openChat(friend){
 activeFriend=friend;$("emptyState").classList.add("hidden");$("messages").classList.remove("hidden");$("messageForm").classList.remove("hidden");$("callActions").classList.remove("hidden");
 $("chatName").textContent="@"+friend.username;$("chatStatus").textContent="Private conversation";$("chatAvatar").textContent=initials(friend.username);
 await loadMessages();if(messageChannel)await db.removeChannel(messageChannel);
 messageChannel=db.channel("messages-"+[user.id,friend.id].sort().join("-")).on("postgres_changes",{event:"INSERT",schema:"public",table:"messages",filter:`receiver_id=eq.${user.id}`},payload=>{if(payload.new.sender_id===friend.id)appendMessage(payload.new)}).subscribe();
 // Sender-side realtime is filtered separately because a postgres filter can target only one column.
 const senderChannel=db.channel("sent-"+user.id).on("postgres_changes",{event:"INSERT",schema:"public",table:"messages",filter:`sender_id=eq.${user.id}`},payload=>{if(payload.new.receiver_id===friend.id)appendMessage(payload.new)}).subscribe();
 messageChannel._senderChannel=senderChannel;
 await loadFriends();
}
async function loadMessages(){
 const {data,error}=await db.from("messages").select("*").or(`and(sender_id.eq.${user.id},receiver_id.eq.${activeFriend.id}),and(sender_id.eq.${activeFriend.id},receiver_id.eq.${user.id})`).order("created_at",{ascending:true}).limit(150);
 if(error){toast("Couldn't load messages.");return}
 $("messages").innerHTML="";(data||[]).forEach(appendMessage);$("messages").scrollTop=$("messages").scrollHeight;
}
function appendMessage(m){
 if(!activeFriend||!((m.sender_id===user.id&&m.receiver_id===activeFriend.id)||(m.sender_id===activeFriend.id&&m.receiver_id===user.id)))return;
 if($("messages").querySelector(`[data-id="${m.id}"]`))return;
 const mine=m.sender_id===user.id,wrap=document.createElement("div");wrap.className="bubble-row"+(mine?" mine":"");wrap.dataset.id=m.id;
 const d=new Date(m.created_at);wrap.innerHTML=`<div class="bubble">${escapeHtml(m.body)}<time>${d.toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})}</time></div>`;$("messages").appendChild(wrap);$("messages").scrollTop=$("messages").scrollHeight;
}
$("messageForm").addEventListener("submit",async e=>{
 e.preventDefault();if(!activeFriend)return;const body=$("messageInput").value.trim();if(!body)return;
 $("messageInput").value="";
 const {error}=await db.from("messages").insert({sender_id:user.id,receiver_id:activeFriend.id,body});
 if(error){toast("Message not sent: "+error.message);$("messageInput").value=body}
});

function openDialog(id){$(id).showModal()}
$("addFriendBtn").onclick=$("emptyAddBtn").onclick=()=>{ $("searchResult").innerHTML="";$("searchUsername").value="";openDialog("friendDialog")};
$("searchForm").addEventListener("submit",async e=>{
 e.preventDefault();const name=$("searchUsername").value.trim().toLowerCase();$("searchResult").textContent="Searching…";
 const {data,error}=await db.from("profiles").select("id,username").eq("username",name).maybeSingle();
 if(error||!data){$("searchResult").textContent="No account found with that username.";return}
 if(data.id===user.id){$("searchResult").textContent="That's your own username.";return}
 const {data:existing}=await db.from("friendships").select("friend_id").eq("user_id",user.id).eq("friend_id",data.id).maybeSingle();
 if(existing){$("searchResult").textContent="You're already friends.";return}
 const {data:pending}=await db.from("friend_requests").select("id").eq("sender_id",user.id).eq("receiver_id",data.id).eq("status","pending").maybeSingle();
 if(pending){$("searchResult").textContent="Friend request already sent.";return}
 const row=document.createElement("div");row.className="result-row";row.innerHTML=`<span class="avatar">${initials(data.username)}</span><div class="grow"><strong>@${escapeHtml(data.username)}</strong><small>Connect with this person</small></div><button class="primary" id="sendRequest">Add</button>`;$("searchResult").replaceChildren(row);
 $("sendRequest").onclick=async()=>{const {error}=await db.from("friend_requests").insert({sender_id:user.id,receiver_id:data.id});if(error)toast(error.message);else{toast("Friend request sent.");$("sendRequest").disabled=true;$("sendRequest").textContent="Sent"}};
});
$("requestsBtn").onclick=async()=>{await loadRequests(true);openDialog("requestsDialog")};
async function loadRequests(show=false){
 const {data,error}=await db.from("friend_requests").select("id,sender_id,profiles!friend_requests_sender_id_fkey(username)").eq("receiver_id",user.id).eq("status","pending");
 if(error)return;$("requestCount").textContent=data.length?`(${data.length})`:"";
 if(show){const list=$("requestsList");list.innerHTML="";if(!data.length){list.textContent="No pending requests.";return}
 data.forEach(r=>{const el=document.createElement("div");el.className="result-row";el.innerHTML=`<span class="avatar">${initials(r.profiles.username)}</span><div class="grow"><strong>@${escapeHtml(r.profiles.username)}</strong><small>Wants to connect</small></div><button class="primary">Accept</button>`;el.querySelector("button").onclick=async()=>{const {error}=await db.rpc("accept_friend_request",{request_id:r.id});if(error)toast(error.message);else{toast("Friend added!");el.remove();await loadFriends();await loadRequests()}};list.appendChild(el)})}
}

// WebRTC calls use Supabase as a private signaling mailbox. HTTPS is required for camera/mic.
async function beginCall(video){
 if(!activeFriend)return;
 try{
  localStream=await navigator.mediaDevices.getUserMedia({audio:true,video});
  $("localVideo").srcObject=localStream;$("localVideo").classList.toggle("hidden",!video);
  $("remoteVideo").classList.toggle("hidden",!video);
  callPeer=activeFriend;callId=crypto.randomUUID();callInitiator=true;
  $("callPerson").textContent="@"+callPeer.username;$("callStatus").textContent="Calling…";$("callAvatar").textContent=initials(callPeer.username);
  openDialog("callDialog");await setupPeer();
  const offer=await pc.createOffer();await pc.setLocalDescription(offer);
  await sendSignal("offer",{sdp:offer});
 }catch(err){toast("Call couldn't start: "+err.message);cleanupCall()}
}
$("voiceBtn").onclick=()=>beginCall(false);$("videoBtn").onclick=()=>beginCall(true);
async function setupPeer(){
 pc=new RTCPeerConnection({iceServers:[{urls:"stun:stun.l.google.com:19302"}]});
 localStream.getTracks().forEach(t=>pc.addTrack(t,localStream));
 pc.ontrack=e=>{$("remoteVideo").srcObject=e.streams[0];$("callStatus").textContent="Connected"};
 pc.onicecandidate=e=>{if(e.candidate)sendSignal("candidate",e.candidate.toJSON())};
 pc.onconnectionstatechange=()=>{if(pc.connectionState==="connected")$("callStatus").textContent="Connected";if(["failed","disconnected"].includes(pc.connectionState))$("callStatus").textContent="Connection interrupted"};
 if(callChannel)await db.removeChannel(callChannel);
 callChannel=db.channel("call-"+[user.id,callPeer.id].sort().join("-")).on("postgres_changes",{event:"INSERT",schema:"public",table:"call_signals",filter:`to_user=eq.${user.id}`},async payload=>{
  const s=payload.new;if(s.from_user!==callPeer.id)return;await handleSignal(s);
 }).subscribe();
 // Also listen to our outgoing signals to detect remote answers only through receiver channel above.
}
async function sendSignal(kind,payload){
 if(!callPeer||!callId)return;const {error}=await db.from("call_signals").insert({from_user:user.id,to_user:callPeer.id,call_id:callId,kind,payload});
 if(error)console.error("Signaling error",error);
}
async function handleSignal(s){
 if(s.kind==="offer"&&!pc){
  callPeer={id:s.from_user,username:activeFriend?.id===s.from_user?activeFriend.username:"Friend"};callId=s.call_id;callInitiator=false;
  try{localStream=await navigator.mediaDevices.getUserMedia({audio:true,video:true});$("localVideo").srcObject=localStream;$("callPerson").textContent="@"+callPeer.username;$("callStatus").textContent="Incoming call";openDialog("callDialog");await setupPeer();await pc.setRemoteDescription(s.payload);const answer=await pc.createAnswer();await pc.setLocalDescription(answer);await sendSignal("answer",{sdp:answer});}catch(e){toast("Couldn't answer call: "+e.message);cleanupCall()}
 }else if(s.call_id===callId&&s.kind==="answer"&&callInitiator){await pc.setRemoteDescription(s.payload);$("callStatus").textContent="Connecting…"}
 else if(s.call_id===callId&&s.kind==="candidate"&&pc){try{await pc.addIceCandidate(s.payload)}catch(e){console.warn(e)}}
 else if(s.call_id===callId&&s.kind==="hangup"){cleanupCall(false);toast("Call ended")}
}
$("hangupBtn").onclick=async()=>{await sendSignal("hangup",{});cleanupCall()};
$("muteBtn").onclick=()=>{muted=!muted;localStream?.getAudioTracks().forEach(t=>t.enabled=!muted);$("muteBtn").textContent=muted?"Unmute mic":"Mute mic"};
$("cameraBtn").onclick=()=>{cameraOff=!cameraOff;localStream?.getVideoTracks().forEach(t=>t.enabled=!cameraOff);$("cameraBtn").textContent=cameraOff?"Camera on":"Camera off"};
function cleanupCall(close=true){
 if(pc){pc.close();pc=null}if(localStream){localStream.getTracks().forEach(t=>t.stop());localStream=null}
 $("localVideo").srcObject=null;$("remoteVideo").srcObject=null;if(close&&$("callDialog").open)$("callDialog").close();
 callPeer=null;callId=null;callInitiator=false;muted=false;cameraOff=false;
}
window.addEventListener("beforeunload",()=>{if(messageChannel)db.removeChannel(messageChannel);if(callChannel)db.removeChannel(callChannel);cleanupCall(false)});
