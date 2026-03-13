/* =====================================================
   GLOBAL USER
===================================================== */
let currentUser = localStorage.getItem("weddingUser") || null;

/* FORCE LOGIN */
if(!currentUser && !window.location.pathname.includes("login.html")){
  window.location.href = "login.html";
}

function setCurrentUser(name) {
  currentUser = name;
  localStorage.setItem("weddingUser", name);
}


/* ========================================
AUTO LOGOUT AFTER INACTIVITY
======================================== */

const INACTIVITY_LIMIT = 15 * 60 * 1000; // 15 minutes
let inactivityTimer;

/* Reset timer whenever user interacts */
function resetInactivityTimer() {

  clearTimeout(inactivityTimer);

  inactivityTimer = setTimeout(() => {

    alert("You were logged out due to inactivity.");

    logout();

  }, INACTIVITY_LIMIT);

}

/* Track activity */
["click","mousemove","keydown","scroll","touchstart"].forEach(event => {
  document.addEventListener(event, resetInactivityTimer);
});

/* Start timer when page loads */
resetInactivityTimer();




/* =====================================================
   DOM READY
===================================================== */
document.addEventListener("DOMContentLoaded", () => {

  const page = document.body.dataset.page;
  if (!page) return;

  const socket = io();
  const gallery = document.getElementById("gallery");

  const uploadToggle = document.getElementById("uploadToggle");
  const uploadForm = document.getElementById("uploadForm");
  const mediaInput = document.getElementById("mediaInput");
  const nameInput = document.getElementById("nameInput");

  if(currentUser && nameInput){
    nameInput.value = currentUser;
  }

  const descriptionInput = document.getElementById("descriptionInput");
  const submitUpload = document.getElementById("submitUpload");

  /* =====================================================
     SAFE FETCH
  ===================================================== */
  async function safeFetch(url, options = {}) {
    const res = await fetch(url, options);
    if (!res.ok) {
      const text = await res.text();
      throw new Error(text);
    }
    return res.json();
  }

  /* =====================================================
     LOAD POSTS
  ===================================================== */
  async function loadPosts() {
    const posts = await safeFetch(`/posts/${page}`);
    gallery.innerHTML = "";
    posts.forEach(p => gallery.appendChild(renderPost(p)));
  }

  socket.on("refreshPage", (incomingPage) => {
    if (incomingPage === page) loadPosts();
  });

  /* =====================================================
     UPLOAD
  ===================================================== */
  
/* =====================================================
UPLOAD WITH SPINNER + PROGRESS
===================================================== */

const uploadStatus = document.getElementById("uploadStatus");
const uploadProgressBar = document.getElementById("uploadProgressBar");
const uploadProgressText = document.getElementById("uploadProgressText");

uploadToggle?.addEventListener("click", () => {
  uploadForm.classList.toggle("hidden");
});

submitUpload?.addEventListener("click", (e) => {

  e.preventDefault();

  if (!mediaInput.files.length) return alert("Select file");
  if (!nameInput.value.trim()) return alert("Enter name");

  setCurrentUser(nameInput.value.trim());

  const formData = new FormData();
  formData.append("media", mediaInput.files[0]);
  formData.append("username", nameInput.value.trim());
  formData.append("description", descriptionInput.value.trim());

  const xhr = new XMLHttpRequest();

  xhr.open("POST", `/upload/${page}`, true);

  /* SHOW SPINNER */

  uploadStatus.classList.remove("hidden");
  uploadProgressBar.style.width = "0%";
  uploadProgressText.innerText = "Uploading...";

  submitUpload.disabled = true;

  /* TRACK PROGRESS */

  xhr.upload.onprogress = function(e){

    if(e.lengthComputable){

      const percent = Math.round((e.loaded / e.total) * 100);

      uploadProgressBar.style.width = percent + "%";

      uploadProgressText.innerText = `Uploading ${percent}%`;

    }

  };

  /* UPLOAD COMPLETE */

  xhr.onload = () => {

    uploadProgressBar.style.width = "100%";
    uploadProgressText.innerText = "Upload Complete 🎉";

    uploadForm.reset();

    setTimeout(() => {

      uploadStatus.classList.add("hidden");
      submitUpload.disabled = false;

      uploadForm.classList.add("hidden");

      socket.emit("pageUpdated", page);

    }, 800);

  };

  xhr.onerror = () => {

    uploadProgressText.innerText = "Upload Failed ❌";

    submitUpload.disabled = false;

  };

  xhr.send(formData);

});




  /* =====================================================
     RENDER POST
  ===================================================== */
  function renderPost(post) {

    
    const postBox = document.createElement("div");
    postBox.className = "post";

    const isVideo = /\.(mp4|mov|webm)$/i.test(post.media);

    let mediaElement;

    if (isVideo) {
    
      const video = document.createElement("video");
      video.src = post.media;
      video.onclick = () => openLightbox(post.media, true);

      video.controls = true;
      video.loading = "lazy";
    
      mediaElement = video;
      postBox.appendChild(video);
    
    } else {
    
      const img = document.createElement("img");
      img.src = post.media;
      img.onclick = () => openLightbox(post.media, false);
      img.loading = "lazy";
    
      mediaElement = img;
      postBox.appendChild(img);
    }
    
    
    /* ============================
       DOWNLOAD BUTTON
    ============================ */
    
    if(currentUser){
    
      const downloadBtn = document.createElement("button");
      downloadBtn.textContent = "⬇ Download";
      downloadBtn.className = "download-btn";
    
      downloadBtn.onclick = () => {
    
        const link = document.createElement("a");
        link.href = post.media;
        link.download = "wedding-memory";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    
      };
    
      postBox.appendChild(downloadBtn);
    }

    const desc = document.createElement("p");
    desc.innerHTML = `<strong>${post.username}</strong>: ${post.description}`;
    postBox.appendChild(desc);

    /* POST ACTIONS */
    const actions = document.createElement("div");
    actions.className = "post-actions";

    if(currentUser === post.username){

      const editBtn = document.createElement("button");
      editBtn.textContent = "Edit";

      const deleteBtn = document.createElement("button");
      deleteBtn.textContent = "Delete";

      actions.append(editBtn, deleteBtn);
      postBox.appendChild(actions);

      editBtn.onclick = async () => {

        const newText = prompt("Edit post:", post.description);
        if (!newText) return;

        await safeFetch(`/edit-post/${page}/${post.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ description: newText })
        });

        socket.emit("pageUpdated", page);
      };

      deleteBtn.onclick = async () => {

        if (!confirm("Delete this post?")) return;

        await safeFetch(`/delete-post/${page}/${post.id}`, {
          method: "DELETE"
        });

        socket.emit("pageUpdated", page);
      };
    }

    /* ADD COMMENT */
    const commentInput = document.createElement("input");
    commentInput.placeholder = "Write a comment...";

    const commentBtn = document.createElement("button");
    commentBtn.textContent = "Post";
    commentBtn.classList.add("gap");

    commentBtn.onclick = async () => {

      if (!commentInput.value.trim()) return;

      await safeFetch(`/add-comment/${page}/${post.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: currentUser,
          text: commentInput.value.trim()
        })
      });

      socket.emit("pageUpdated", page);
    };

    postBox.append(commentInput, commentBtn);

    /* COMMENTS */
    const commentsWrapper = document.createElement("div");

    post.comments?.forEach(comment => {
      commentsWrapper.appendChild(renderComment(post, comment));
    });

    postBox.appendChild(commentsWrapper);

    return postBox;
  }

  /* =====================================================
     RENDER COMMENT
  ===================================================== */
  function renderComment(post, comment) {

    const container = document.createElement("div");
    container.className = "comment-container fade-in";

    const textDiv = document.createElement("div");
    textDiv.innerHTML = `<strong>${comment.name}</strong>: ${comment.text}`;
    container.appendChild(textDiv);

    const actions = document.createElement("div");
    actions.className = "comment-actions";

    const replyBtn = document.createElement("button");
    replyBtn.textContent = "Reply";

    actions.append(replyBtn);

    replyBtn.onclick = () => createReplyInput(post, comment, container);

    if(currentUser === comment.name){

      const editBtn = document.createElement("button");
      editBtn.textContent = "Edit";

      const deleteBtn = document.createElement("button");
      deleteBtn.textContent = "Delete";

      actions.append(editBtn, deleteBtn);

      editBtn.onclick = async () => {

        const newText = prompt("Edit comment:", comment.text);
        if (!newText) return;

        await safeFetch(`/edit-comment/${page}/${post.id}/${comment.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: newText })
        });

        socket.emit("pageUpdated", page);
      };

      deleteBtn.onclick = async () => {

        if (!confirm("Delete this comment?")) return;

        await safeFetch(`/delete-comment/${page}/${post.id}/${comment.id}`, {
          method: "DELETE"
        });

        socket.emit("pageUpdated", page);
      };
    }

    container.appendChild(actions);

    const repliesWrapper = document.createElement("div");

    comment.replies?.forEach(reply => {
      repliesWrapper.appendChild(renderReply(post, comment, reply, repliesWrapper));
    });

    container.appendChild(repliesWrapper);

    return container;
  }

  /* =====================================================
     RENDER REPLY
  ===================================================== */
  function renderReply(post, comment, reply, repliesWrapper) {

    const box = document.createElement("div");
    box.className = "reply-container fade-in";

    const textDiv = document.createElement("div");
    textDiv.innerHTML = `<strong>${reply.name}</strong>: ${reply.text}`;
    box.appendChild(textDiv);

    const actions = document.createElement("div");
    actions.className = "reply-actions";

    const replyBtn = document.createElement("button");
    replyBtn.textContent = "Reply";

    actions.append(replyBtn);

    replyBtn.onclick = () => createReplyInput(post, comment, repliesWrapper);

    if(currentUser === reply.name){

      const editBtn = document.createElement("button");
      editBtn.textContent = "Edit";

      const deleteBtn = document.createElement("button");
      deleteBtn.textContent = "Delete";

      actions.append(editBtn, deleteBtn);

      editBtn.onclick = async () => {

        const newText = prompt("Edit reply:", reply.text);
        if (!newText) return;

        await safeFetch(`/edit-reply/${page}/${post.id}/${comment.id}/${reply.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: newText })
        });

        socket.emit("pageUpdated", page);
      };

      deleteBtn.onclick = async () => {

        if (!confirm("Delete this reply?")) return;

        await safeFetch(`/delete-reply/${page}/${post.id}/${comment.id}/${reply.id}`, {
          method: "DELETE"
        });

        socket.emit("pageUpdated", page);
      };
    }

    box.appendChild(actions);

    return box;
  }

  /* =====================================================
     CREATE REPLY INPUT
  ===================================================== */
  function createReplyInput(post, comment, wrapper) {

    const inputBox = document.createElement("div");
    inputBox.style.marginTop = "5px";

    const name = document.createElement("input");
    name.placeholder = "Your name";

    if(currentUser) name.value = currentUser;

    const text = document.createElement("input");
    text.placeholder = "Write reply...";

    const btn = document.createElement("button");
    btn.textContent = "Post";
    btn.classList.add("gap");


    btn.onclick = async () => {

      if (!text.value.trim()) return;
      if (!name.value.trim()) return alert("Enter name");

      setCurrentUser(name.value.trim());

      await safeFetch(
        `/add-reply/${page}/${post.id}/${comment.id}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name.value.trim(),
            text: text.value.trim()
          })
        }
      );

      socket.emit("pageUpdated", page);
    };

    inputBox.append(name, text, btn);
    wrapper.appendChild(inputBox);
  }

  loadPosts();
});

/* =====================================================
   CAROUSEL
===================================================== */

const track = document.querySelector(".carousel-track");
const slides = document.querySelectorAll(".carousel-card");
const nextBtn = document.querySelector(".next");
const prevBtn = document.querySelector(".prev");

if(track && nextBtn && prevBtn){

let index = 0;

function updateCarousel(){
  track.style.transform = `translateX(-${index * 100}%)`;
}

nextBtn.addEventListener("click",()=>{
  index++;
  if(index >= slides.length) index = 0;
  updateCarousel();
});

prevBtn.addEventListener("click",()=>{
  index--;
  if(index < 0) index = slides.length - 1;
  updateCarousel();
});

setInterval(()=>{
  index++;
  if(index >= slides.length) index = 0;
  updateCarousel();
},4000);

}

/* =====================================================
   LOGOUT
===================================================== */

const logoutBtn = document.getElementById("logoutBtn");

if(logoutBtn){
  logoutBtn.addEventListener("click", () => {
    localStorage.removeItem("weddingUser");
    window.location.href = "login.html";
  });
}


/* =============================
LIGHTBOX
============================= */

const lightbox = document.getElementById("lightbox");
const lightboxImage = document.getElementById("lightboxImage");
const lightboxVideo = document.getElementById("lightboxVideo");
const lightboxClose = document.getElementById("lightboxClose");

function openLightbox(src,isVideo){

  lightbox.classList.remove("hidden");

  if(isVideo){
    lightboxVideo.src = src;
    lightboxVideo.style.display = "block";
    lightboxImage.style.display = "none";
  }else{
    lightboxImage.src = src;
    lightboxImage.style.display = "block";
    lightboxVideo.style.display = "none";
  }

}

function closeLightbox(){
  lightbox.classList.add("hidden");
  lightboxVideo.pause();
}

lightboxClose.onclick = closeLightbox;

lightbox.onclick = (e)=>{
  if(e.target === lightbox){
    closeLightbox();
  }
};