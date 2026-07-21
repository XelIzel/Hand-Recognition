console.log("Hands =", typeof Hands);

const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

function saveAnswer(id, answer) {
  let data = JSON.parse(localStorage.getItem("quizData")) || [];

  const existing = data.find(item => item.id === id);

  if (existing) {
    if (answer === "Setuju") existing.setuju++;
    else existing.tidakSetuju++;
  } else {
    data.push({
      id: id,
      setuju: answer === "Setuju" ? 1 : 0,
      tidakSetuju: answer === "Tidak Setuju" ? 1 : 0
    });
  }

  localStorage.setItem("quizData", JSON.stringify(data));
  localStorage.setItem("lastUpdated", new Date().toISOString());
}

const bubble = document.createElement("div");
bubble.id = "bubble";
bubble.style.position = "absolute";
bubble.style.bottom = "20px";
bubble.style.left = "50%";
bubble.style.transform = "translateX(-50%)";
bubble.style.background = "white";
bubble.style.padding = "10px 30px";
bubble.style.borderRadius = "12px";
bubble.style.fontSize = "22px";
bubble.style.opacity = "0";
bubble.style.transition = "all 0.3s ease";
document.body.appendChild(bubble);

function showPing(text) {
  bubble.innerText = text;
  bubble.style.opacity = "1";

}

const questions = [
  { id: 1, showPing: "Apakah kamu menyadari adanya perubahan iklim di dunia saat ini?", agree:{showPing:"Kamu setuju 👍"}, disagree:{showPing:"Kamu tidak setuju 👎"} },
  { id: 2, showPing: "Apakah kamu percaya manusia berperan dalam perubahan iklim?", agree:{showPing:"Kamu setuju 👍"}, disagree:{showPing:"Kamu tidak setuju 👎"} },
  { id: 3, showPing: "Apakah kamu setuju bahwa pemerintah harus bertindak lebih tegas untuk mengatasi perubahan iklim?", agree:{showPing:"Kamu setuju 👍"}, disagree:{showPing:"Kamu tidak setuju 👎"} },
  { id: 4, showPing: "Apakah menurutmu dampak perubahan iklim akan semakin parah di masa depan?", agree:{showPing:"Kamu setuju 👍"}, disagree:{showPing:"Kamu tidak setuju 👎"} },
  { id: 5, showPing: "Apakah sekarang sudah terlambat untuk mencegah dampak perubahan iklim yang lebih buruk?", agree:{showPing:"Kamu setuju 👍"}, disagree:{showPing:"Kamu tidak setuju 👎"} },
  { id: 6, showPing: "Apakah kamu percaya bahwa teknologi dapat membantu mengatasi perubahan iklim?", agree:{showPing:"Kamu setuju 👍"}, disagree:{showPing:"Kamu tidak setuju 👎"} },
  { id: 7, showPing: "Apakah kamu merasa bahwa teknologi dapat berdampak buruk pada lingkungan?", agree:{showPing:"Kamu setuju 👍"}, disagree:{showPing:"Kamu tidak setuju 👎"} }
];

function shuffleArray(array) {
  let shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    let j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

let shuffledQuestions = shuffleArray(questions);
let currentIndex = 0;
let currentQuestion = null;
let waitingForAnswer = false;

function showQuestion() {
  if (currentIndex >= shuffledQuestions.length) {
    showPing("Terima kasih sudah berpartisipasi! 🙏");
    updateLastUpdated();
    waitingForAnswer = false;
    running = false;
    return;
  }

  currentQuestion = shuffledQuestions[currentIndex];
  currentIndex++;

  showPing(currentQuestion.showPing);
  waitingForAnswer = true;
}

const fingers = {
  thumb:  [0, 1, 2, 3, 4],
  index:  [0, 5, 6, 7, 8],
  middle: [0, 9, 10, 11, 12],
  ring:   [0, 13, 14, 15, 16],
  pinky:  [0, 17, 18, 19, 20],
};

function drawFingerSkeleton(lm) {
  ctx.strokeStyle = "lime";
  ctx.lineWidth = 2;

  for (const indices of Object.values(fingers)) {
    ctx.beginPath();
    indices.forEach((i, idx) => {
      const x = lm[i].x * canvas.width;
      const y = lm[i].y * canvas.height;
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }
  lm.forEach((point) => { 
    ctx.beginPath(); 
    ctx.arc(point.x * canvas.width, point.y * canvas.height, 4, 0, Math.PI * 2); 
    ctx.fillStyle = "red"; 
    ctx.fill(); 
  }); 
}

function isBackOfHand(lm, handedness) {
  const thumb = lm[4];
  const pinky = lm[20];

  if (handedness === "Left") return thumb.x > pinky.x;
  if (handedness === "Right") return thumb.x < pinky.x;
}

function isAgreeGesture(lm, handedness) {
  const thumbUp = lm[4].y < lm[3].y && lm[4].y < lm[2].y;

  const fingersClosed =
    lm[8].y > lm[6].y &&
    lm[12].y > lm[10].y &&
    lm[16].y > lm[14].y &&
    lm[20].y > lm[18].y;

  const back = isBackOfHand(lm, handedness);

  return thumbUp && fingersClosed && back;
}

function isDisagreeGesture(lm) {
  const thumbDown = lm[4].y > lm[3].y && lm[4].y > lm[2].y;

  const fingersClosed =
    lm[8].y > lm[6].y &&
    lm[12].y > lm[10].y &&
    lm[16].y > lm[14].y &&
    lm[20].y > lm[18].y;

  return thumbDown && fingersClosed;
}

const hands = new Hands({
  locateFile: file =>
    `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
});

hands.setOptions({
  maxNumHands: 2,
  modelComplexity: 1,
  minDetectionConfidence: 0.7,
  minTrackingConfidence: 0.7
});

let lastTrigger = 0;
let gestureActive = false;
const cooldown = 3000;

hands.onResults((results) => {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(results.image, 0, 0, canvas.width, canvas.height);

  if (!results.multiHandLandmarks) return;

  let agreeDetected = false;
  let disagreeDetected = false;

  results.multiHandLandmarks.forEach((lm, i) => {
    drawFingerSkeleton(lm);

    if (!results.multiHandedness || !results.multiHandedness[i]) return;
    const handedness = results.multiHandedness[i].label;

    if (isAgreeGesture(lm, handedness)) agreeDetected = true;
    if (isDisagreeGesture(lm)) disagreeDetected = true;
  });

  const now = Date.now();

  if (
    agreeDetected &&
    waitingForAnswer &&
    !gestureActive &&
    now - lastTrigger > cooldown
  ) {
    showPing(currentQuestion.agree.showPing);
    saveAnswer(currentQuestion.id, "Setuju");

    lastTrigger = now;
    gestureActive = true;
    waitingForAnswer = false;

    setTimeout(showQuestion, 2000);
  }

  if (
    disagreeDetected &&
    waitingForAnswer &&
    !gestureActive &&
    now - lastTrigger > cooldown
  ) {
    showPing(currentQuestion.disagree.showPing);
    saveAnswer(currentQuestion.id, "Tidak Setuju");

    lastTrigger = now;
    gestureActive = true;
    waitingForAnswer = false;

    setTimeout(showQuestion, 2000);
  }

  if (!agreeDetected && !disagreeDetected) {
    gestureActive = false;
  }
});

async function startCamera() {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: true
  });

  video.srcObject = stream;

  return new Promise(resolve => {
    video.onloadedmetadata = () => resolve(video);
  });
}

let running = true;

async function run() {
  await startCamera();

  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;

  setTimeout(showQuestion, 2000);

  async function process() {
    if (!running) return;

    await hands.send({ image: video });
    requestAnimationFrame(process);
  }

  process();
}

run();

const restartBtn = document.getElementById("restartBtn");

if (restartBtn) {
  restartBtn.addEventListener("click", () => {
    localStorage.setItem("quizData", JSON.stringify([]));
    localStorage.removeItem("lastUpdated");

    shuffledQuestions = shuffleArray(questions);
    currentIndex = 0;
    waitingForAnswer = false;

    showPing("Data direset! 🔄");
    setTimeout(showQuestion, 1500);
  });
}