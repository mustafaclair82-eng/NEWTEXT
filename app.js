const SUPABASE_URL = "https://jgqcbsmyodjuwddhgona.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_zXi9rHgFwGcBh6_QQwzJDA_mys2FXU8";
const db = window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY,{auth:{storage:window.sessionStorage,persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
const $=id=>document.getElementById(id);let mode="login",user=null,profile=null,active=null,chatChannel=null,globalChannel=null;
let unreadState={},unreadStorageKey=null,typingTimer=null,remoteTypingTimer=null,lastTypingSent=0,chatChannelReady=false;
const MESSAGE_PAGE_SIZE=50;
let messagePaging={key:null,oldest:null,hasMore:false,loading:false,group:false};
function readUnreadState(){try{return unreadStorageKey?JSON.parse(localStorage.getItem(unreadStorageKey)||"{}"):{} }catch{return {}}}
function writeUnreadState(){if(unreadStorageKey)localStorage.setItem(unreadStorageKey,JSON.stringify(unreadState));refreshUnreadDots()}
function chatUnreadKey(type,id){return `${type}:${id}`}
function addUnread(type,id,messageId){if(!unreadStorageKey)return;const latest=readUnreadState(),key=chatUnreadKey(type,id),ids=Array.isArray(latest[key])?latest[key]:[];if(!ids.includes(messageId))ids.push(messageId);unreadState={...latest,[key]:ids};writeUnreadState()}
function clearUnread(type,id){if(!unreadStorageKey)return;const latest=readUnreadState(),key=chatUnreadKey(type,id);if(latest[key]){delete latest[key];unreadState=latest;writeUnreadState()}else{unreadState=latest;refreshUnreadDots()}}
function unreadCount(type,id){const value=unreadState[chatUnreadKey(type,id)];return Array.isArray(value)?value.length:0}
function refreshUnreadDots(){document.querySelectorAll(".friend-item[data-chat-key]").forEach(button=>{const count=(unreadState[button.dataset.chatKey]||[]).length;button.classList.toggle("has-unread",count>0);button.setAttribute("aria-label",count?`${button.dataset.chatKey.startsWith("group:")?"Group":"Friend"}, ${count} unread message${count===1?"":"s"}`:button.dataset.chatKey)})}
window.addEventListener("storage",event=>{if(!unreadStorageKey||event.key!==unreadStorageKey)return;const incoming=(()=>{try{return JSON.parse(event.newValue||"{}")}catch{return {}}})();for(const [key,ids] of Object.entries(incoming)){const merged=new Set([...(unreadState[key]||[]),...(Array.isArray(ids)?ids:[])]);incoming[key]=[...merged]}unreadState=incoming;if(!document.hidden&&active){const key=chatUnreadKey(active.type,active.id);if(unreadState[key]?.length)clearUnread(active.type,active.id);else refreshUnreadDots()}else refreshUnreadDots()});
let prefs={browser:false,sound:false,...JSON.parse(localStorage.getItem("connectPrefs")||"{}")} ;
function toast(s){const e=$("toast");e.textContent=s;e.classList.add("show");setTimeout(()=>e.classList.remove("show"),2600)}
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function initials(s){return (s||"?").trim().slice(0,1).toUpperCase()}
function avatar(el,p){el.textContent="";if(p?.avatar_url){const img=document.createElement("img");img.src=p.avatar_url;img.alt="";img.referrerPolicy="no-referrer";img.onerror=()=>{el.textContent=initials(p.display_name||p.username)};el.appendChild(img)}else el.textContent=initials(p?.display_name||p?.username)}
function setAuthMessage(s){$("authMessage").textContent=s}
function setMode(m){mode=m;$("loginTab").classList.toggle("active",m==="login");$("signupTab").classList.toggle("active",m==="signup");$("usernameLabel").classList.toggle("hidden",m!=="signup");$("authSubmit").textContent=m==="login"?"Log in":"Create account";setAuthMessage("")}
$("loginTab").onclick=()=>setMode("login");$("signupTab").onclick=()=>setMode("signup");
$("authForm").addEventListener("submit",async e=>{e.preventDefault();setAuthMessage("");const email=$("email").value.trim(),password=$("password").value,username=$("username").value.trim().toLowerCase();$("authSubmit").disabled=true;try{if(mode==="signup"){if(!/^[a-z0-9_]{3,20}$/.test(username))throw Error("Username must be 3–20 characters: letters, numbers, underscores.");const {data,error}=await db.auth.signUp({email,password,options:{data:{username}}});if(error)throw error;if(!data.session){setAuthMessage("Check your email to confirm your account, then log in.");return}}else{const {error}=await db.auth.signInWithPassword({email,password});if(error)throw error}}catch(err){setAuthMessage(err.message||"Something went wrong.")}finally{$("authSubmit").disabled=false}});
async function startApp(u){user=u;unreadStorageKey=`connectUnread:${u.id}`;unreadState=readUnreadState();const {data,error}=await db.from("profiles").select("id,username,display_name,avatar_url").eq("id",u.id).single();if(error||!data){toast("Profile not ready. Try refreshing.");return}profile=data;$("authView").classList.add("hidden");$("appView").classList.remove("hidden");updateMyProfile();await Promise.all([loadFriends(),loadGroups(),loadRequests()]);refreshUnreadDots();subscribeGlobal()}
function updateMyProfile(){$("myName").textContent=profile.display_name||profile.username;$("myHandle").textContent="@"+profile.username;avatar($("myAvatar"),profile)}
async function logout(){await db.auth.signOut();location.reload()}$("logoutBtn").onclick=logout;
db.auth.onAuthStateChange((ev,s)=>{if(s?.user&&!user)setTimeout(()=>startApp(s.user),0);else if(!s)user=null});(async()=>{const {data}=await db.auth.getSession();if(data.session)await startApp(data.session.user)})();
function personButton(p,type="friend"){const b=document.createElement("button");b.className="friend-item"+(active?.id===p.id?" selected":"");b.dataset.chatKey=chatUnreadKey(type==="group"?"group":"direct",p.id);const av=document.createElement("span");av.className="avatar";avatar(av,p);const label=document.createElement("span");label.className="friend-label";const copy=document.createElement("span");copy.className="friend-copy";copy.innerHTML=`<strong>${esc(p.name||p.display_name||p.username)}</strong><small>${type==="group"?"Group chat":"@"+esc(p.username)}</small>`;label.append(copy);b.append(av,label);b.onclick=()=>type==="group"?openGroup(p):openDirect(p);return b}
async function fetchFriendProfiles(){
  // Read friendship rows in either direction so older one-way records still appear.
  const {data:links,error:linksError}=await db.from("friendships")
    .select("user_id,friend_id")
    .or(`user_id.eq.${user.id},friend_id.eq.${user.id}`);
  if(linksError)throw linksError;
  const ids=[...new Set((links||[]).map(row=>row.user_id===user.id?row.friend_id:row.user_id).filter(Boolean))];
  if(!ids.length)return [];
  const {data:people,error:peopleError}=await db.from("profiles")
    .select("id,username,display_name,avatar_url").in("id",ids);
  if(peopleError)throw peopleError;
  const byId=new Map((people||[]).map(person=>[person.id,person]));
  return ids.map(id=>byId.get(id)).filter(Boolean);
}
async function loadFriends(){
  const list=$("friendsList");
  try{
    const people=await fetchFriendProfiles();
    list.innerHTML="";
    if(!people.length){list.innerHTML='<p class="muted pad">No friends yet. Tap + Add.</p>';return}
    people.forEach(person=>list.appendChild(personButton(person)));
  }catch(error){
    console.error("Unable to load friends:",error);
    list.innerHTML='<p class="muted pad">Could not load friends. Check your connection and refresh.</p>';
    toast("Couldn't load friends: "+(error.message||"Unknown database error"));
  }
}
async function loadGroups(){const {data,error}=await db.from("conversation_members").select("conversation_id,conversations(id,name,avatar_url)").eq("user_id",user.id);if(error){console.error(error);$("groupsList").innerHTML='<p class="muted pad">Groups unavailable. Run the updated SQL setup.</p>';return}const list=$("groupsList");list.innerHTML="";(data||[]).forEach(r=>{if(r.conversations)list.appendChild(personButton({id:r.conversations.id,name:r.conversations.name,avatar_url:r.conversations.avatar_url},"group"))});if(!data?.length)list.innerHTML='<p class="muted pad">No groups yet.</p>'}
async function openDirect(friend){stopTyping();active={type:"direct",id:friend.id,person:friend};clearUnread("direct",friend.id);$("chatName").textContent=friend.display_name||"@"+friend.username;$("chatStatus").textContent="Private conversation";avatar($("chatAvatar"),friend);await showChat();await loadDirectMessages();subscribeChat();}
async function openGroup(group){stopTyping();active={type:"group",id:group.id,person:group};clearUnread("group",group.id);$("chatName").textContent=group.name;$("chatStatus").textContent="Group conversation";avatar($("chatAvatar"),group);await showChat();await loadGroupMessages();subscribeChat()}
async function showChat(){$("emptyState").classList.add("hidden");$("messages").classList.remove("hidden");$("messageForm").classList.remove("hidden");const options=$("chatOptionsBtn");options.classList.remove("hidden");options.style.display="inline-flex";options.textContent="Options";}
function activeMessageKey(){return active?`${active.type}:${active.id}`:null}
function directMessageQuery(friendId){return db.from("messages").select("*").or(`and(sender_id.eq.${user.id},receiver_id.eq.${friendId}),and(sender_id.eq.${friendId},receiver_id.eq.${user.id})`)}
function groupMessageQuery(groupId){return db.from("group_messages").select("id,conversation_id,sender_id,body,created_at,media_path,media_type,media_name,profiles(username,display_name)").eq("conversation_id",groupId)}
async function loadDirectMessages(){
  if(!active||active.type!=="direct")return;const key=activeMessageKey(),friendId=active.id;
  const {data,error}=await directMessageQuery(friendId).order("created_at",{ascending:false}).limit(MESSAGE_PAGE_SIZE);
  if(error){toast("Couldn't load messages: "+error.message);return}if(activeMessageKey()!==key)return;
  const rows=(data||[]).reverse();messagePaging={key,oldest:rows[0]?.created_at||null,hasMore:(data||[]).length===MESSAGE_PAGE_SIZE,loading:false,group:false};renderMessages(rows,false);
}
async function loadGroupMessages(){
  if(!active||active.type!=="group")return;const key=activeMessageKey(),groupId=active.id;
  const {data,error}=await groupMessageQuery(groupId).order("created_at",{ascending:false}).limit(MESSAGE_PAGE_SIZE);
  if(error){toast("Couldn't load group messages: "+error.message);return}if(activeMessageKey()!==key)return;
  const rows=(data||[]).reverse();messagePaging={key,oldest:rows[0]?.created_at||null,hasMore:(data||[]).length===MESSAGE_PAGE_SIZE,loading:false,group:true};renderMessages(rows,true);
}
function renderMessages(rows,group){const box=$("messages");box.innerHTML="";rows.forEach(m=>appendMessage(m,group,false));box.scrollTop=box.scrollHeight}
async function loadOlderMessages(){
  const key=activeMessageKey();if(!key||messagePaging.key!==key||!messagePaging.hasMore||messagePaging.loading||!messagePaging.oldest)return;
  messagePaging.loading=true;const box=$("messages"),oldHeight=box.scrollHeight,oldTop=box.scrollTop;
  try{
    const query=messagePaging.group?groupMessageQuery(active.id):directMessageQuery(active.id);
    const {data,error}=await query.lt("created_at",messagePaging.oldest).order("created_at",{ascending:false}).limit(MESSAGE_PAGE_SIZE);
    if(error)throw error;if(activeMessageKey()!==key)return;
    const rows=(data||[]).reverse();
    if(rows.length){const fragment=document.createDocumentFragment();rows.forEach(m=>appendMessage(m,messagePaging.group,false,fragment));box.prepend(fragment);messagePaging.oldest=rows[0].created_at;box.scrollTop=oldTop+(box.scrollHeight-oldHeight)}
    if(rows.length<MESSAGE_PAGE_SIZE)messagePaging.hasMore=false;
  }catch(error){toast("Couldn't load older messages: "+(error.message||"Unknown error"))}
  finally{if(activeMessageKey()===key)messagePaging.loading=false}
}
async function refreshRecentMessages(){
  if(!active)return;const key=activeMessageKey(),group=active.type==="group";
  const query=group?groupMessageQuery(active.id):directMessageQuery(active.id);
  const {data,error}=await query.order("created_at",{ascending:false}).limit(MESSAGE_PAGE_SIZE);
  if(error){console.error("Message refresh failed:",error);return}if(activeMessageKey()!==key)return;
  const box=$("messages"),wasNearBottom=box.scrollHeight-box.scrollTop-box.clientHeight<100;
  (data||[]).reverse().forEach(m=>{if(!box.querySelector(`[data-id="${m.id}"]`))appendMessage(m,group,false)});
  if(wasNearBottom)box.scrollTop=box.scrollHeight;
}
$("messages").addEventListener("scroll",()=>{if($("messages").scrollTop<100)loadOlderMessages()});
function appendMessage(m,group,scroll=true,target=$("messages")){
  if(!active||$("messages").querySelector(`[data-id="${m.id}"]`))return;
  const mine=m.sender_id===user.id,row=document.createElement("div");
  row.className="bubble-row"+(mine?" mine":"");row.dataset.id=m.id;
  const bubble=document.createElement("div");bubble.className="bubble";
  if(group&&!mine){const who=document.createElement("small");who.className="sender-name";who.textContent=m.profiles?.display_name||m.profiles?.username||"Member";bubble.appendChild(who)}
  if(m.media_path&&m.media_type){
    const loading=document.createElement("div");loading.className="media-loading";loading.textContent="Loading attachment…";bubble.appendChild(loading);
    db.storage.from("connect-chat-media").createSignedUrl(m.media_path,3600).then(({data,error})=>{
      loading.remove();if(error){const unavailable=document.createElement("div");unavailable.className="media-unavailable";unavailable.textContent="Attachment unavailable";bubble.insertBefore(unavailable,bubble.querySelector("time"));return}
      if(m.media_type.startsWith("image/")){const img=document.createElement("img");img.className="chat-media";img.src=data.signedUrl;img.alt=m.media_name||"Shared image";img.loading="lazy";bubble.insertBefore(img,bubble.querySelector("time"))}
      else if(m.media_type.startsWith("video/")){const video=document.createElement("video");video.className="chat-media";video.src=data.signedUrl;video.controls=true;video.preload="metadata";bubble.insertBefore(video,bubble.querySelector("time"))}
    }).catch(()=>{loading.textContent="Attachment unavailable"});
  }
  if(m.body&&m.body!=="Photo"&&m.body!=="Video"){const body=document.createElement("div");body.textContent=m.body;bubble.appendChild(body)}
  const time=document.createElement("time");time.textContent=new Date(m.created_at).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"});bubble.appendChild(time);
  row.appendChild(bubble);target.appendChild(row);if(scroll&&target===$("messages"))target.scrollTop=target.scrollHeight;
}
let selectedMedia=null;
$("attachBtn").onclick=()=>$("mediaInput").click();
$("mediaInput").addEventListener("change",()=>{selectedMedia=$("mediaInput").files?.[0]||null;if(selectedMedia){$("messageInput").placeholder=selectedMedia.name;toast("Attachment ready: "+selectedMedia.name)}});
$("messageForm").addEventListener("submit",async e=>{
  e.preventDefault();if(!active)return;
  stopTyping();
  const body=$("messageInput").value.trim(),file=selectedMedia;
  if(!body&&!file)return;
  if(file){
    const isImage=file.type.startsWith("image/"),isVideo=file.type.startsWith("video/");
    if(!isImage&&!isVideo){toast("Choose an image or video file.");return}
    const maxBytes=isVideo?50*1024*1024:15*1024*1024;
    if(file.size>maxBytes){toast(isVideo?"Videos must be 50 MB or smaller.":"Images must be 15 MB or smaller.");return}
  }
  const sendButton=$("messageForm").querySelector(".send-btn");sendButton.disabled=true;
  try{
    let mediaPath=null;
    if(file){
      const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,"_").slice(-100)||"attachment";
      const path=active.type==="group"?`group/${active.id}/${user.id}/${crypto.randomUUID()}-${safeName}`:`direct/${user.id}/${active.id}/${crypto.randomUUID()}-${safeName}`;
      const {error:uploadError}=await db.storage.from("connect-chat-media").upload(path,file,{cacheControl:"3600",upsert:false,contentType:file.type});
      if(uploadError)throw uploadError;mediaPath=path;
    }
    const messageBody=body||(file?(file.type.startsWith("image/")?"Photo":"Video"):"");
    const payload={sender_id:user.id,body:messageBody,...(mediaPath?{media_path:mediaPath,media_type:file.type,media_name:file.name}: {})};
    const result=active.type==="direct"?await db.from("messages").insert({...payload,receiver_id:active.id}):await db.from("group_messages").insert({...payload,conversation_id:active.id});
    if(result.error)throw result.error;
    $("messageInput").value="";$("mediaInput").value="";selectedMedia=null;$("messageInput").placeholder="Write a message…";
    await refreshRecentMessages();
  }catch(error){toast("Message not sent: "+(error.message||"Unknown error"));}
  finally{sendButton.disabled=false}
});
function openDialog(id){$(id).showModal()}
$("addFriendBtn").onclick=$("emptyAddBtn").onclick=()=>{$("searchResult").innerHTML="";$("searchUsername").value="";openDialog("friendDialog")};
$("searchForm").addEventListener("submit",async e=>{e.preventDefault();const name=$("searchUsername").value.trim().toLowerCase();$("searchResult").textContent="Searching…";const {data,error}=await db.from("profiles").select("id,username,display_name,avatar_url").eq("username",name).maybeSingle();if(error||!data){$("searchResult").textContent="No account found with that username.";return}if(data.id===user.id){$("searchResult").textContent="That's your own username.";return}const {data:existing}=await db.from("friendships").select("friend_id").eq("user_id",user.id).eq("friend_id",data.id).maybeSingle();if(existing){$("searchResult").textContent="You're already friends.";return}const {data:prior}=await db.from("friend_requests").select("id,status").eq("sender_id",user.id).eq("receiver_id",data.id).maybeSingle();if(prior?.status==="pending"){ $("searchResult").textContent="Friend request already sent.";return}const row=document.createElement("div");row.className="result-row";row.innerHTML=`<span class="avatar">${esc(initials(data.display_name||data.username))}</span><div class="grow"><strong>${esc(data.display_name||data.username)}</strong><small>@${esc(data.username)}</small></div><button class="primary" id="sendRequest">Add</button>`;$("searchResult").replaceChildren(row);$("sendRequest").onclick=async()=>{const result=prior?await db.from("friend_requests").update({status:"pending"}).eq("id",prior.id):await db.from("friend_requests").insert({sender_id:user.id,receiver_id:data.id});if(result.error)toast(result.error.message);else{toast("Friend request sent.");$("sendRequest").disabled=true;$("sendRequest").textContent="Sent"}}});
$("requestsBtn").onclick=async()=>{await loadRequests(true);openDialog("requestsDialog")};
async function loadRequests(show=false){const {data,error}=await db.from("friend_requests").select("id,sender_id,profiles!friend_requests_sender_id_fkey(id,username,display_name,avatar_url)").eq("receiver_id",user.id).eq("status","pending");if(error)return;$("requestCount").textContent=data.length?`(${data.length})`:"";if(!show)return;const list=$("requestsList");list.innerHTML="";if(!data.length){list.textContent="No pending requests.";return}data.forEach(r=>{const el=document.createElement("div");el.className="result-row";el.innerHTML=`<div class="grow"><strong>${esc(r.profiles?.display_name||r.profiles?.username)}</strong><small>@${esc(r.profiles?.username)}</small></div><button class="primary">Accept</button><button class="secondary">Decline</button>`;const [accept,decline]=el.querySelectorAll("button");accept.onclick=async()=>{const {error}=await db.rpc("accept_friend_request",{request_id:r.id});if(error)toast(error.message);else{toast("Friend added!");el.remove();await loadFriends();await loadRequests()}};decline.onclick=async()=>{const {error}=await db.from("friend_requests").update({status:"declined"}).eq("id",r.id).eq("receiver_id",user.id);if(error)toast(error.message);else{toast("Request declined.");el.remove();await loadRequests()}};list.appendChild(el)})}
$("newGroupBtn").onclick=async()=>{let people;try{people=await fetchFriendProfiles()}catch(error){toast("Couldn't load friends: "+(error.message||"Unknown database error"));return}const area=$("groupFriends");area.innerHTML="";people.forEach(person=>{const label=document.createElement("label");label.className="check-row";label.innerHTML=`<input type="checkbox" value="${person.id}" class="member-check"><span>${esc(person.display_name||person.username)} <small>@${esc(person.username)}</small></span>`;area.appendChild(label)});if(!people.length)area.textContent="Add friends before creating a group.";$("groupName").value="";openDialog("groupDialog")};
$("groupForm").addEventListener("submit",async e=>{e.preventDefault();const name=$("groupName").value.trim(),ids=[...document.querySelectorAll(".member-check:checked")].map(x=>x.value);if(!ids.length){toast("Choose at least one friend.");return}const {data,error}=await db.rpc("create_group_chat",{group_name:name,member_ids:ids});if(error){toast("Couldn't create group: "+error.message);return}$("groupDialog").close();await loadGroups();const g={id:data,name};await openGroup(g);toast("Group created!")});
async function openGroupOptions(){
  if(!active||active.type!=="group")return;
  const groupId=active.id;
  $("groupOptionsTitle").textContent=active.person?.name||$("chatName").textContent||"Group options";
  $("groupRenameInput").value=active.person?.name||$("chatName").textContent||"";
  const list=$("groupMembersList"),addArea=$("groupAddFriends");
  list.innerHTML='<p class="muted small-note">Loading members…</p>';
  addArea.innerHTML='<p class="muted small-note">Loading friends…</p>';
  $("groupAddBtn").disabled=true;
  openDialog("groupOptionsDialog");
  const {data:members,error:membersError}=await db.from("conversation_members").select("user_id").eq("conversation_id",groupId);
  if(membersError){list.textContent="Couldn't load group members: "+membersError.message;return}
  const ids=[...new Set((members||[]).map(m=>m.user_id))];
  const {data:people,error:peopleError}=ids.length?await db.from("profiles").select("id,username,display_name,avatar_url").in("id",ids):{data:[],error:null};
  if(peopleError){list.textContent="Couldn't load member profiles: "+peopleError.message;return}
  const byId=new Map((people||[]).map(person=>[person.id,person]));list.innerHTML="";
  ids.forEach(id=>{const person=byId.get(id);if(!person)return;const row=document.createElement("div");row.className="group-member-row";const pic=document.createElement("span");pic.className="avatar group-member-avatar";avatar(pic,person);const details=document.createElement("div");details.className="grow";const name=document.createElement("strong");name.textContent=person.display_name||person.username;const handle=document.createElement("small");handle.textContent="@"+person.username+(id===user.id?" · You":"");details.append(name,handle);row.append(pic,details);list.appendChild(row)});
  let friends=[];try{friends=await fetchFriendProfiles()}catch(error){addArea.textContent="Couldn't load friends: "+(error.message||"Unknown error");return}
  const eligible=friends.filter(person=>!ids.includes(person.id));addArea.innerHTML="";
  if(!eligible.length){addArea.innerHTML='<p class="muted small-note">All your friends are already in this group.</p>';$("groupAddBtn").disabled=true;return}
  eligible.forEach(person=>{const label=document.createElement("label");label.className="check-row group-add-row";const input=document.createElement("input");input.type="checkbox";input.value=person.id;input.className="group-add-check";const pic=document.createElement("span");pic.className="avatar group-add-avatar";avatar(pic,person);const copy=document.createElement("span");copy.className="grow";copy.innerHTML=`${esc(person.display_name||person.username)} <small>@${esc(person.username)}</small>`;label.append(input,pic,copy);addArea.appendChild(label)});
  $("groupAddBtn").disabled=false;
}
$("groupRenameForm").addEventListener("submit",async e=>{
  e.preventDefault();if(!active||active.type!=="group")return;
  const name=$("groupRenameInput").value.trim();if(!name||name.length>40){toast("Group name must be 1–40 characters.");return}
  const {error}=await db.rpc("update_group_name",{target_conversation:active.id,new_name:name});
  if(error){toast("Couldn't change group name: "+error.message);return}
  active.person={...active.person,name};$("chatName").textContent=name;$("groupOptionsTitle").textContent=name;toast("Group name updated.");await loadGroups();
});
$("groupAddBtn").onclick=async()=>{
  if(!active||active.type!=="group")return;
  const ids=[...document.querySelectorAll(".group-add-check:checked")].map(input=>input.value);
  if(!ids.length){toast("Choose at least one friend to add.");return}
  const button=$("groupAddBtn");button.disabled=true;
  const {error}=await db.rpc("add_group_members",{target_conversation:active.id,member_ids:ids});
  if(error){toast("Couldn't add people: "+error.message);button.disabled=false;return}
  toast(ids.length===1?"Person added to the group.":"People added to the group.");await loadGroups();await openGroupOptions();
};
async function leaveActiveGroup(){
  if(!active||active.type!=="group")return;
  const groupId=active.id;
  if(!confirm("Leave this group? You will no longer see its messages unless someone adds you again."))return;
  const {error}=await db.rpc("leave_group_chat",{target_conversation:groupId});
  if(error){toast("Couldn't leave group: "+error.message);return}
  $("groupOptionsDialog").close();if(chatChannel){chatChannelReady=false;db.removeChannel(chatChannel);chatChannel=null}
  clearUnread("group",groupId);active=null;$("messages").classList.add("hidden");$("messageForm").classList.add("hidden");$("chatOptionsBtn").classList.add("hidden");$("chatOptionsBtn").style.display="none";$("emptyState").classList.remove("hidden");$("chatName").textContent="Your messages";$("chatStatus").textContent="Choose a friend or group to start chatting";toast("You left the group.");await loadGroups();
}
$("chatOptionsBtn").onclick=async()=>{
  if(!active)return;
  if(active.type==="group"){await openGroupOptions();return}
  if(!confirm("Remove this friend? Your existing direct messages will be kept."))return;
  const {error}=await db.rpc("remove_friend",{friend_user_id:active.id});if(error){toast("Couldn't remove friend: "+error.message);return}
  if(chatChannel){chatChannelReady=false;db.removeChannel(chatChannel);chatChannel=null}
  toast("Friend removed.");active=null;$("messages").classList.add("hidden");$("messageForm").classList.add("hidden");$("chatOptionsBtn").classList.add("hidden");$("chatOptionsBtn").style.display="none";$("emptyState").classList.remove("hidden");$("chatName").textContent="Your messages";await loadFriends();
};
$("leaveGroupBtn").onclick=leaveActiveGroup;
$("settingsBtn").onclick=()=>{$("displayName").value=profile.display_name||"";$("editUsername").value=profile.username;$("avatarUrl").value=profile.avatar_url||"";$("browserNotifications").checked=!!prefs.browser;$("soundNotifications").checked=!!prefs.sound;openDialog("settingsDialog")};
$("settingsForm").addEventListener("submit",async e=>{e.preventDefault();const username=$("editUsername").value.trim().toLowerCase(),display_name=$("displayName").value.trim(),avatar_url=$("avatarUrl").value.trim()||null;if(!/^[a-z0-9_]{3,20}$/.test(username)){toast("Username must be 3–20 letters, numbers, or underscores.");return}if(avatar_url&&!/^https:\/\//i.test(avatar_url)){toast("Profile picture URL must start with https://");return}if($("browserNotifications").checked&&"Notification" in window&&Notification.permission==="default"){const permission=await Notification.requestPermission();if(permission!=="granted")$("browserNotifications").checked=false}const {data,error}=await db.from("profiles").update({username,display_name:display_name||null,avatar_url}).eq("id",user.id).select("id,username,display_name,avatar_url").single();if(error){toast("Couldn't save settings: "+error.message);return}profile=data;prefs={browser:$("browserNotifications").checked,sound:$("soundNotifications").checked};localStorage.setItem("connectPrefs",JSON.stringify(prefs));updateMyProfile();$("settingsDialog").close();toast("Settings saved.");await loadFriends()});
function playNotice(){try{const ctx=new (window.AudioContext||window.webkitAudioContext)(),o=ctx.createOscillator(),g=ctx.createGain();o.connect(g);g.connect(ctx.destination);o.frequency.value=660;g.gain.setValueAtTime(.08,ctx.currentTime);g.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.18);o.start();o.stop(ctx.currentTime+.18);o.onended=()=>ctx.close()}catch{}}
function notify(title,body){if(prefs.sound)playNotice();if(prefs.browser&&"Notification" in window&&Notification.permission==="granted"&&document.hidden)new Notification(title,{body})}
function subscribeGlobal(){if(globalChannel)db.removeChannel(globalChannel);globalChannel=db.channel("connect-global-"+user.id).on("postgres_changes",{event:"INSERT",schema:"public",table:"messages",filter:`receiver_id=eq.${user.id}`},async p=>{if(p.new.sender_id===user.id)return;const viewing=active?.type==="direct"&&active.id===p.new.sender_id&&!document.hidden;if(!viewing)addUnread("direct",p.new.sender_id,p.new.id);notify("New message","You received a message.");if(viewing)await refreshRecentMessages()}).on("postgres_changes",{event:"INSERT",schema:"public",table:"group_messages"},async p=>{const {data}=await db.from("conversation_members").select("conversation_id").eq("conversation_id",p.new.conversation_id).eq("user_id",user.id).maybeSingle();if(data&&p.new.sender_id!==user.id){const viewing=active?.type==="group"&&active.id===p.new.conversation_id&&!document.hidden;if(!viewing)addUnread("group",p.new.conversation_id,p.new.id);notify("New group message","There is a new message in one of your groups.");if(viewing)await refreshRecentMessages()}}).on("postgres_changes",{event:"INSERT",schema:"public",table:"conversation_members",filter:`user_id=eq.${user.id}`},async()=>{await loadGroups()}).on("postgres_changes",{event:"UPDATE",schema:"public",table:"conversations"},async p=>{await loadGroups();if(active?.type==="group"&&active.id===p.new.id){active.person={...active.person,name:p.new.name};$("chatName").textContent=p.new.name;$("groupOptionsTitle").textContent=p.new.name}}).subscribe()}
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&active){clearUnread(active.type,active.id);refreshRecentMessages()}})
function chatChannelName(){if(active.type==="group")return "connect-chat-group-"+active.id;const ids=[user.id,active.id].sort();return "connect-chat-direct-"+ids[0]+"-"+ids[1]}
function setChatStatusDefault(){if(!active)return;$("chatStatus").textContent=active.type==="group"?"Group conversation":"Private conversation"}
function stopTyping(){if(typingTimer){clearTimeout(typingTimer);typingTimer=null}if(chatChannel&&chatChannelReady&&active)chatChannel.send({type:"broadcast",event:"typing",payload:{user_id:user.id,typing:false}}).catch(error=>console.warn("Typing status could not be cleared:",error));}
function sendTyping(){if(!active||!chatChannel)return;const now=Date.now();if(chatChannelReady&&now-lastTypingSent>900){lastTypingSent=now;chatChannel.send({type:"broadcast",event:"typing",payload:{user_id:user.id,typing:true,name:profile?.display_name||profile?.username||"Someone"}}).catch(error=>console.warn("Typing status could not be sent:",error))}if(typingTimer)clearTimeout(typingTimer);const key=activeMessageKey();typingTimer=setTimeout(()=>{if(activeMessageKey()===key)stopTyping()},1800)}
function subscribeChat(){if(chatChannel){chatChannelReady=false;db.removeChannel(chatChannel)}if(remoteTypingTimer){clearTimeout(remoteTypingTimer);remoteTypingTimer=null}if(!active)return;lastTypingSent=0;const channelName=chatChannelName();chatChannel=db.channel(channelName).on("broadcast",{event:"typing"},({payload})=>{if(!active||payload?.user_id===user.id)return;if(payload?.typing){const name=active.type==="direct"?(active.person?.display_name||active.person?.username||payload.name||"Someone"):(payload.name||"Someone");$("chatStatus").textContent=name+" is typing…";if(remoteTypingTimer)clearTimeout(remoteTypingTimer);const key=activeMessageKey();remoteTypingTimer=setTimeout(()=>{if(activeMessageKey()===key)setChatStatusDefault()},2600)}else{if(remoteTypingTimer)clearTimeout(remoteTypingTimer);setChatStatusDefault()}}).on("postgres_changes",{event:"INSERT",schema:"public",table:active.type==="group"?"group_messages":"messages"},p=>{if(active?.type==="group"&&p.new.conversation_id===active.id)refreshRecentMessages();else if(active?.type==="direct"&&((p.new.sender_id===user.id&&p.new.receiver_id===active.id)||(p.new.sender_id===active.id&&p.new.receiver_id===user.id)))refreshRecentMessages()}).subscribe((status,error)=>{if(status==="SUBSCRIBED"){chatChannelReady=true;console.info("Chat realtime channel ready:",channelName);const input=$("messageInput");if(input?.value.trim())sendTyping()}else if(status==="CHANNEL_ERROR"||status==="TIMED_OUT"||status==="CLOSED"){chatChannelReady=false;console.warn("Chat realtime channel status:",status,error||"")}})}
$("messageInput").addEventListener("input",()=>{if($("messageInput").value.trim())sendTyping();else stopTyping()});
$("messageInput").addEventListener("blur",stopTyping);
window.addEventListener("beforeunload",()=>{if(chatChannel)db.removeChannel(chatChannel);if(globalChannel)db.removeChannel(globalChannel)});
