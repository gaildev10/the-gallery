/* =====================================================
   DEPENDENCIES
===================================================== */
const express = require("express");
const cors = require("cors");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
require("dotenv").config();
const http = require("http");
const { Server } = require("socket.io");
const { v2: cloudinary } = require("cloudinary");

/* =====================================================
   APP + SOCKET SERVER
===================================================== */
const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*" }
});

const PORT = process.env.PORT || 3000;

/* =====================================================
   MIDDLEWARE
===================================================== */
app.use(cors());
app.use(express.json());
app.use(express.static("public"));

/* =====================================================
   CLOUDINARY CONFIG
===================================================== */
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});

/* =====================================================
   MULTER (MEMORY STORAGE)
===================================================== */
const upload = multer({ storage: multer.memoryStorage() });

/* =====================================================
   DATA STORAGE
===================================================== */
const DATA_FILE = path.join(__dirname, "data.json");

function loadData() {
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify({
      wedding: [],
      dinner: [],
      shower: [],
      bride: [],
      groom: [],
      chance: []
    }, null, 2));
  }
  return JSON.parse(fs.readFileSync(DATA_FILE));
}

function saveData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

function notifyPageUpdate(page) {
  io.emit("refreshPage", page);
}

/* =====================================================
   SOCKET CONNECTION
===================================================== */
io.on("connection", (socket) => {
  console.log("User connected:", socket.id);
});

/* =====================================================
   GET POSTS
===================================================== */
app.get("/posts/:page", (req, res) => {
  const data = loadData();
  res.json(data[req.params.page] || []);
});

/* =====================================================
   UPLOAD MEDIA
===================================================== */
app.post("/upload/:page", upload.single("media"), async (req, res) => {
  try {
    const { page } = req.params;
    const { username, description } = req.body;

    if (!req.file) {
      return res.status(400).json({ error: "No file uploaded" });
    }

    const uploadResult = await new Promise((resolve, reject) => {
      cloudinary.uploader.upload_stream(
        { resource_type: "auto" },
        (err, result) => {
          if (err) reject(err);
          else resolve(result);
        }
      ).end(req.file.buffer);
    });

    const data = loadData();
    if (!data[page]) data[page] = [];

    const newPost = {
      id: Date.now(),
      username,
      description,
      media: uploadResult.secure_url,
      comments: []
    };

    data[page].unshift(newPost);
    saveData(data);

    notifyPageUpdate(page);

    res.json(newPost);

  } catch (err) {
    console.error("UPLOAD ERROR:", err);
    res.status(500).json({ error: err.message });
  }
});

/* =====================================================
   EDIT POST
===================================================== */
app.put("/edit-post/:page/:postId", (req, res) => {
  const { page, postId } = req.params;
  const { description } = req.body;

  const data = loadData();
  const post = data[page]?.find(p => p.id == postId);
  if (!post) return res.status(404).send("Post not found");

  post.description = description;
  saveData(data);
  notifyPageUpdate(page);

  res.json({ success: true });
});

/* =====================================================
   DELETE POST
===================================================== */
app.delete("/delete-post/:page/:postId", (req, res) => {
  const { page, postId } = req.params;
  const data = loadData();

  data[page] = data[page]?.filter(p => p.id != postId) || [];
  saveData(data);
  notifyPageUpdate(page);

  res.json({ success: true });
});

/* =====================================================
   ADD COMMENT
===================================================== */
app.post("/add-comment/:page/:postId", (req, res) => {
  const { page, postId } = req.params;
  const { name, text } = req.body;

  const data = loadData();
  const post = data[page]?.find(p => p.id == postId);
  if (!post) return res.status(404).send("Post not found");

  const newComment = {
    id: Date.now(),
    name,
    text,
    replies: []
  };

  post.comments.unshift(newComment);
  saveData(data);
  notifyPageUpdate(page);

  res.json(newComment);
});

/* =====================================================
   EDIT COMMENT
===================================================== */
app.put("/edit-comment/:page/:postId/:commentId", (req, res) => {
  const { page, postId, commentId } = req.params;
  const { text } = req.body;

  const data = loadData();
  const post = data[page]?.find(p => p.id == postId);
  const comment = post?.comments.find(c => c.id == commentId);

  if (!comment) return res.status(404).send("Comment not found");

  comment.text = text;
  saveData(data);
  notifyPageUpdate(page);

  res.json({ success: true });
});

/* =====================================================
   DELETE COMMENT
===================================================== */
app.delete("/delete-comment/:page/:postId/:commentId", (req, res) => {
  const { page, postId, commentId } = req.params;

  const data = loadData();
  const post = data[page]?.find(p => p.id == postId);
  if (!post) return res.status(404).send("Post not found");

  post.comments = post.comments.filter(c => c.id != commentId);
  saveData(data);
  notifyPageUpdate(page);

  res.json({ success: true });
});

/* =====================================================
   ADD REPLY
===================================================== */
app.post("/add-reply/:page/:postId/:commentId", (req, res) => {
  const { page, postId, commentId } = req.params;
  const { name, text } = req.body;

  const data = loadData();
  const post = data[page]?.find(p => p.id == postId);
  const comment = post?.comments.find(c => c.id == commentId);

  if (!comment) return res.status(404).send("Comment not found");

  const newReply = {
    id: Date.now(),
    name,
    text
  };

  comment.replies.push(newReply);
  saveData(data);
  notifyPageUpdate(page);

  res.json(newReply);
});

/* =====================================================
   EDIT REPLY
===================================================== */
app.put("/edit-reply/:page/:postId/:commentId/:replyId", (req, res) => {
  const { page, postId, commentId, replyId } = req.params;
  const { text } = req.body;

  const data = loadData();
  const post = data[page]?.find(p => p.id == postId);
  const comment = post?.comments.find(c => c.id == commentId);
  const reply = comment?.replies.find(r => r.id == replyId);

  if (!reply) return res.status(404).send("Reply not found");

  reply.text = text;
  saveData(data);
  notifyPageUpdate(page);

  res.json({ success: true });
});

/* =====================================================
   DELETE REPLY
===================================================== */
app.delete("/delete-reply/:page/:postId/:commentId/:replyId", (req, res) => {
  const { page, postId, commentId, replyId } = req.params;

  const data = loadData();
  const post = data[page]?.find(p => p.id == postId);
  const comment = post?.comments.find(c => c.id == commentId);

  if (!comment) return res.status(404).send("Comment not found");

  comment.replies = comment.replies.filter(r => r.id != replyId);
  saveData(data);
  notifyPageUpdate(page);

  res.json({ success: true });
});

/* =====================================================
   START SERVER
===================================================== */
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});