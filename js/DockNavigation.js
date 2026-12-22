import { getNavigationIconMarkup } from "./icons.js";

export function getDockItemIconMarkup(item){
  if(item.id==="profile"){
    return `<span class="dock-avatar" aria-hidden="true">
      ${getNavigationIconMarkup("user-round")}
      <img id="dockAvatarImage" class="nav-dock-avatar" alt="" hidden>
    </span>`;
  }
  return `<span class="nav-dock-icon" aria-hidden="true">${getNavigationIconMarkup(item.icon)}</span>`;
}

export function setDockAvatar(dock,avatarUrl){
  const image=dock.querySelector("#dockAvatarImage");
  if(!image) return;
  const fallback=image.parentElement.querySelector(".nav-dock-svg");
  let source=null;
  if(typeof avatarUrl==="string" && avatarUrl.trim()){
    try{
      const url=new URL(avatarUrl.trim(),document.baseURI);
      if(["http:","https:","blob:","data:"].includes(url.protocol)) source=url.href;
    }catch(error){
      source=null;
    }
  }
  if(!source){
    image.removeAttribute("src");
    image.hidden=true;
    fallback.hidden=false;
    return;
  }
  image.onerror=()=>{
    image.hidden=true;
    fallback.hidden=false;
  };
  image.onload=()=>{fallback.hidden=true;};
  fallback.hidden=false;
  image.hidden=false;
  image.src=source;
}

export function setDockActiveItem(dock,page){
  dock.querySelectorAll(".nav-dock-item[data-page]").forEach(button=>{
    const active=button.dataset.page===page;
    button.classList.toggle("active",active);
    if(active) button.setAttribute("aria-current","page");
    else button.removeAttribute("aria-current");
  });
}

export function bindDockNavigation(dock,onNavigate){
  dock.addEventListener("click",event=>{
    const button=event.target instanceof Element
      ? event.target.closest(".nav-dock-item[data-page]")
      : null;
    if(!button || !dock.contains(button)) return;
    setDockActiveItem(dock,button.dataset.page);
    onNavigate(button.dataset.page);
  });
}
