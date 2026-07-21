const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

const statusEl = document.getElementById("train-status");

// ----------------------
// MediaPipe setup
// ----------------------
const holistic = new Holistic({
  locateFile: f => `https://cdn.jsdelivr.net/npm/@mediapipe/holistic/${f}`
});

holistic.setOptions({
  modelComplexity: 1,
  smoothLandmarks: true
});

const cam = new Camera(video, {
  width: 640,
  height: 480,
  onFrame: async () => await holistic.send({ image: video })
});
cam.start();

// ----------------------
// MAIN LOOP
// ----------------------
holistic.onResults(res => {
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // mirror camera
  ctx.save();
  ctx.scale(-1, 1);
  ctx.drawImage(video, -canvas.width, 0, canvas.width, canvas.height);
  ctx.restore();

  if (res.rightHandLandmarks) drawHand(res.rightHandLandmarks);
  if (res.leftHandLandmarks) drawHand(res.leftHandLandmarks);

  captureFrame(res.rightHandLandmarks, res.leftHandLandmarks);

  // prediction (1 OR 2 hands)
  if (model && (res.rightHandLandmarks || res.leftHandLandmarks)) {
    const input = tf.tensor2d([
      extract(res.rightHandLandmarks, res.leftHandLandmarks)
    ]);

    const prob = model.predict(input).dataSync()[0];
    input.dispose();

    updateConf(prob);
  }
});

// ----------------------
// DRAW HAND
// ----------------------
function drawHand(lm) {
  const segs = [
    [0,1,2,3,4],
    [0,5,6,7,8],
    [0,9,10,11,12],
    [0,13,14,15,16],
    [0,17,18,19,20]
  ];

  ctx.strokeStyle = "#22c55e";
  ctx.lineWidth = 2;

  for (const seg of segs) {
    ctx.beginPath();
    seg.forEach((i, idx) => {
      const x = canvas.width - lm[i].x * canvas.width;
      const y = lm[i].y * canvas.height;
      idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  lm.forEach(p => {
    ctx.beginPath();
    ctx.arc(canvas.width - p.x * canvas.width, p.y * canvas.height, 3, 0, Math.PI * 2);
    ctx.fillStyle = "#ef4444";
    ctx.fill();
  });
}

// ----------------------
// NORMALIZE
// ----------------------
function normalize(lm) {
  const w = lm[0], mcp = lm[9];
  const scale = Math.sqrt(
    (mcp.x - w.x)**2 +
    (mcp.y - w.y)**2 +
    (mcp.z - w.z)**2
  ) || 1;

  const out = [];
  for (let i = 0; i < 21; i++) {
    out.push((lm[i].x - w.x) / scale + (Math.random() - 0.5) * 0.02);
    out.push((lm[i].y - w.y) / scale + (Math.random() - 0.5) * 0.02);
    out.push((lm[i].z - w.z) / scale + (Math.random() - 0.5) * 0.02);
  }
  return out;
}

// ----------------------
// EXTRACT (1 OR 2 HANDS)
// ----------------------
function extract(right, left) {
  const empty = new Array(63).fill(0);
  return [
    ...(right ? normalize(right) : empty),
    ...(left ? normalize(left) : empty)
  ];
}

// ----------------------
// DATA
// ----------------------
let samples = { clone_sign: [], not_sign: [] };
let recording = null;
let model = null;

function captureFrame(right, left) {
  if (!recording || (!right && !left)) return;

  samples[recording].push(extract(right, left));

  document.getElementById("count-clone").textContent = samples.clone_sign.length;
  document.getElementById("count-other").textContent = samples.not_sign.length;
}

// ----------------------
// RECORD SYSTEM
// ----------------------
const COUNTDOWN = 3;
const RECORD_TIME = 4;

let countdownTimer = null;
let recordTimer = null;

function startCountdown(label) {
  cancelRecording();

  const badge = document.getElementById("rec-badge");
  let t = COUNTDOWN;

  badge.classList.add("active");
  badge.textContent = `GET READY… ${t}`;

  countdownTimer = setInterval(() => {
    t--;
    if (t > 0) {
      badge.textContent = `GET READY… ${t}`;
    } else {
      clearInterval(countdownTimer);
      startRec(label);
    }
  }, 1000);
}

function startRec(label) {
  recording = label;
  let t = RECORD_TIME;

  const badge = document.getElementById("rec-badge");
  badge.textContent = `● REC ${t}s`;

  recordTimer = setInterval(() => {
    t--;
    if (t > 0) {
      badge.textContent = `● REC ${t}s`;
    } else {
      stopRec();
      statusEl.textContent = "Done recording!";
    }
  }, 1000);
}

function stopRec() {
  recording = null;
  clearInterval(recordTimer);
  document.getElementById("rec-badge").classList.remove("active");
}

function cancelRecording() {
  clearInterval(countdownTimer);
  clearInterval(recordTimer);
  recording = null;
}

// buttons
document.getElementById("btn-rec-clone").onclick = () => startCountdown("clone_sign");
document.getElementById("btn-rec-other").onclick = () => startCountdown("not_sign");

// ----------------------
// TRAIN MODEL
// ----------------------
document.getElementById("btn-train").onclick = async () => {
  if (samples.clone_sign.length < 5 || samples.not_sign.length < 5) {
    statusEl.textContent = "Need more samples!";
    return;
  }

  const xs = [], ys = [];

  samples.clone_sign.forEach(s => { xs.push(s); ys.push(1); });
  samples.not_sign.forEach(s => { xs.push(s); ys.push(0); });

  const xT = tf.tensor2d(xs);
  const yT = tf.tensor1d(ys);

  if (model) model.dispose();

  model = tf.sequential();
  model.add(tf.layers.dense({ inputShape: [126], units: 128, activation: "relu" }));
  model.add(tf.layers.dropout({ rate: 0.3 }));
  model.add(tf.layers.dense({ units: 64, activation: "relu" }));
  model.add(tf.layers.dropout({ rate: 0.2 }));
  model.add(tf.layers.dense({ units: 1, activation: "sigmoid" }));

  model.compile({
    optimizer: tf.train.adam(0.0005),
    loss: "binaryCrossentropy",
    metrics: ["accuracy"]
  });

  statusEl.textContent = "Training...";

  await model.fit(xT, yT, { epochs: 80, batchSize: 16 });

  xT.dispose();
  yT.dispose();

  statusEl.textContent = "Model ready!";
};

// ----------------------
// EXPORT DATA
// ----------------------
document.getElementById("btn-export-data").addEventListener("click", () => {
  if (samples.clone_sign.length === 0 && samples.not_sign.length === 0) {
    statusEl.textContent = "No data to export!";
    return;
  }

  const blob = new Blob(
    [JSON.stringify(samples, null, 2)],
    { type: "application/json" }
  );

  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = "gesture-data.json";
  a.click();

  URL.revokeObjectURL(url);

  statusEl.textContent = "Data exported!";
});

// ----------------------
// IMPORT DATA
// ----------------------
document.getElementById("btn-import-data").addEventListener("click", () => {
  document.getElementById("import-data-input").click();
});

document.getElementById("import-data-input").addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();

  reader.onload = (ev) => {
    try {
      const data = JSON.parse(ev.target.result);

      samples.clone_sign.push(...(data.clone_sign || []));
      samples.not_sign.push(...(data.not_sign || []));

      document.getElementById("count-clone").textContent = samples.clone_sign.length;
      document.getElementById("count-other").textContent = samples.not_sign.length;

      statusEl.textContent = "Data imported!";
    } catch (err) {
      console.error(err);
      statusEl.textContent = "Invalid file!";
    }
  };

  reader.readAsText(file);
});

// ----------------------
// SAVE MODEL
// ----------------------
document.getElementById("btn-save-model").addEventListener("click", async () => {
  if (!model) {
    statusEl.textContent = "Train a model first!";
    return;
  }

  await model.save("downloads://gesture-model");

  statusEl.textContent = "Model saved!";
});

// ----------------------
// CLEAR DATA
// ----------------------
document.getElementById("btn-clear-data").addEventListener("click", () => {
  samples = { clone_sign: [], not_sign: [] };

  document.getElementById("count-clone").textContent = "0";
  document.getElementById("count-other").textContent = "0";

  statusEl.textContent = "Data cleared!";
});

// ----------------------
// CONFIDENCE UI
// ----------------------
function updateConf(prob) {
  document.getElementById("conf-fill").style.width = `${prob * 100}%`;
  document.getElementById("conf-label").textContent = `${(prob * 100).toFixed(0)}%`;
}