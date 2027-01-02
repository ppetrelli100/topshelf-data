/* Reveals the "Updates" nav link only for allow-listed signed-in users.
   Cosmetic only: the real lock is the Cloudflare Access policy on updates.html. */
(function(){
  var OK=["paulash@gmail.com","mjebben@gmail.com","simeen21@yahoo.com"];
  var a=document.getElementById("navUpdates");
  try{
    fetch("/cdn-cgi/access/get-identity",{credentials:"same-origin"})
      .then(function(r){return r.ok?r.json():null;})
      .then(function(j){
        var e=((j&&j.email)||"").toLowerCase();
        if(e && OK.indexOf(e)>-1){
          if(a) a.style.display="";
          document.documentElement.classList.add("upd-ok");
        }
      })
      .catch(function(){});
  }catch(e){}
})();
