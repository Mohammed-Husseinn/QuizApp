const decodeHtml = (value) => {
  if (typeof value !== "string") return "";
  const textarea = document.createElement("textarea");
  textarea.innerHTML = value;
  return textarea.value;
};

const escapeHtml = (value) => {
  if (typeof value !== "string") return "";
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
};

const shuffleArray = (items) => {
  const array = [...items];
  for (let i = array.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
};

const titleCase = (value) => {
  if (!value) return "";
  return value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();
};

class QuizApp {
  constructor() {
    this.questions = [];
    this.currentIndex = 0;
    this.score = 0;
    this.timer = null;
    this.isLocked = false;
    this.settings = null;
    this.ui = new UI(this);
    this.sounds = new SoundManager();
  }

  async start(settings) {
    const amount = Math.max(1, Math.min(50, parseInt(settings.amount, 10) || 10));
    this.settings = { ...settings, amount };
    this.currentIndex = 0;
    this.score = 0;
    this.isLocked = false;

    this.ui.hideSetup();
    this.ui.showLoading();

    try {
      const data = await this.fetchQuestions(this.settings);
      if (!Array.isArray(data) || data.length === 0) {
        this.ui.showError("No questions found. Try a different category or difficulty.");
        this.ui.showSetup();
        return;
      }

      this.questions = data.map(q => new Question(q));
      this.showQuestion();
    } catch (err) {
      console.error(err);
      this.ui.showError(
        "Couldn't load questions. If you opened index.html directly, run a local server."
      );
      this.ui.showSetup();
    }
  }

  async fetchQuestions({ amount, difficulty, type, category }) {
    const params = new URLSearchParams({
      amount: amount || 10
    });

    if (difficulty) params.append("difficulty", difficulty);
    if (type) params.append("type", type);
    if (category) params.append("category", category);

    const url = `https://opentdb.com/api.php?${params.toString()}`;
    const res = await fetch(url);
    const data = await res.json();
    if (data.response_code !== 0) {
      return [];
    }
    return data.results;
  }

  showQuestion() {
    if (this.currentIndex >= this.questions.length) {
      const total = this.questions.length;
      const ratio = total ? this.score / total : 0;
      if (ratio >= 0.5) {
        this.sounds.playWin();
      } else {
        this.sounds.playLose();
      }
      this.ui.showResult(this.score, this.questions.length, this.settings);
      return;
    }

    this.isLocked = false;
    const question = this.questions[this.currentIndex];
    this.ui.renderQuestion({
      question,
      index: this.currentIndex,
      total: this.questions.length,
      score: this.score,
      settings: this.settings
    });

    if (this.timer) {
      this.timer.stop();
    }

    this.timer = new Timer(
      15,
      () => {
        if (this.isLocked) return;
        this.isLocked = true;
        this.ui.showTimeUp();
        this.ui.revealAnswer(question, null, false, this.score);
        setTimeout(() => this.nextQuestion(), 800);
      },
      (time) => this.ui.updateTimer(time)
    );
    this.timer.start();
  }

  submitAnswer(answer) {
    if (this.isLocked) return;
    this.isLocked = true;

    if (this.timer) {
      this.timer.stop();
    }
    const question = this.questions[this.currentIndex];
    const isCorrect = question.isCorrect(answer);

    if (isCorrect) {
      this.score++;
      this.sounds.playCorrect();
    } else {
      this.sounds.playWrong();
    }

    this.ui.revealAnswer(question, answer, isCorrect, this.score);
    setTimeout(() => this.nextQuestion(), 800);
  }

  nextQuestion() {
    this.currentIndex++;
    this.showQuestion();
  }

  restart() {
    if (this.timer) {
      this.timer.stop();
    }
    this.questions = [];
    this.currentIndex = 0;
    this.score = 0;
    this.isLocked = false;
    this.ui.showSetup();
    this.ui.clearBoard();
  }
}

class Question {
  constructor(data) {
    this.text = decodeHtml(data.question);
    this.correct = decodeHtml(data.correct_answer);
    this.answers = shuffleArray([
      ...data.incorrect_answers.map(decodeHtml),
      this.correct
    ]);
    this.category = decodeHtml(data.category || "");
    this.difficulty = data.difficulty || "";
    this.type = data.type || "";
  }

  isCorrect(answer) {
    return answer === this.correct;
  }
}

class UI {
  constructor(app) {
    this.app = app;
    this.containerEl = document.getElementById("questionsContainer");
    this.setupEl = document.getElementById("quizOptions");

    if (!this.containerEl) {
      this.containerEl = document.body;
    }
  }

  hideSetup() {
    if (this.setupEl) {
      this.setupEl.classList.add("hidden");
    }
  }

  showSetup() {
    if (this.setupEl) {
      this.setupEl.classList.remove("hidden");
    }
  }

  clearBoard() {
    if (this.containerEl) {
      this.containerEl.innerHTML = "";
    }
  }

  showLoading() {
    this.containerEl.innerHTML = `
      <div class="game-card loading-overlay">
        <div class="loading-spinner"></div>
        <div class="loading-text">Loading</div>
      </div>
    `;
  }

  renderQuestion({ question, index, total, score, settings }) {
    const progress = Math.round(((index + 1) / total) * 100);
    const categoryLabel = question.category || settings.categoryLabel || "Random Category";
    const difficultyValue = (question.difficulty || settings.difficulty || "").toLowerCase();
    const difficultyClass = ["easy", "medium", "hard"].includes(difficultyValue)
      ? difficultyValue
      : "easy";
    const difficultyLabel = question.difficulty
      ? titleCase(question.difficulty)
      : (settings.difficultyLabel || titleCase(settings.difficulty) || "Any");
    const difficultyIcon = difficultyClass === "hard"
      ? "fa-skull"
      : difficultyClass === "medium"
        ? "fa-face-meh"
        : "fa-face-smile";
    const roundLabel = `${index + 1}/${total}`;

    const answersMarkup = question.answers.map((ans, answerIndex) => `
      <button class="answer-btn" data-index="${answerIndex}">
        <span class="answer-key">${answerIndex + 1}</span>
        <span class="answer-text">${escapeHtml(ans)}</span>
      </button>
    `).join("");

    const playerName = settings.playerName || "Player";

    this.containerEl.innerHTML = `
      <div class="game-card question-card">
        <div class="xp-bar-container">
          <div class="xp-bar-header">
            <span class="xp-label">Progress</span>
            <span class="xp-value">Round ${roundLabel}</span>
          </div>
          <div class="xp-bar">
            <div class="xp-bar-fill" style="width: ${progress}%;"></div>
          </div>
        </div>

        <div class="stats-row">
          <div class="stat-badge category">
            <i class="fa-solid fa-bookmark"></i> ${escapeHtml(categoryLabel)}
          </div>
          <div class="stat-badge difficulty ${difficultyClass}">
            <i class="fa-solid ${difficultyIcon}"></i> ${escapeHtml(difficultyLabel)}
          </div>
          <div class="stat-badge timer" id="timerBadge">
            <i class="fa-solid fa-stopwatch"></i> <span id="timer">15 s</span>
          </div>
          <div class="stat-badge counter">
            <i class="fa-solid fa-gamepad"></i> ${roundLabel}
          </div>
        </div>

        <div class="question-text" id="question">${escapeHtml(question.text)}</div>
        <div class="answers-grid" id="answers">${answersMarkup}</div>
        <div class="keyboard-hint">Press 1-${question.answers.length} to select</div>

        <div class="score-panel">
          <div class="score-item">
            <div class="score-item-label">Player</div>
            <div class="score-item-value">${escapeHtml(playerName)}</div>
          </div>
          <div class="score-item">
            <div class="score-item-label">Score</div>
            <div class="score-item-value" id="scoreValue">${score}</div>
          </div>
        </div>
      </div>
    `;

    this.questionEl = this.containerEl.querySelector("#question");
    this.answersEl = this.containerEl.querySelector("#answers");
    this.timerEl = this.containerEl.querySelector("#timer");
    this.timerBadgeEl = this.containerEl.querySelector("#timerBadge");

    this.answersEl.querySelectorAll(".answer-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const answerIndex = parseInt(btn.dataset.index, 10);
        const answer = question.answers[answerIndex];
        this.app.submitAnswer(answer);
      });
    });

    document.onkeydown = (e) => {
      const key = parseInt(e.key, 10);
      if (Number.isNaN(key)) return;
      if (key >= 1 && key <= question.answers.length) {
        const answer = question.answers[key - 1];
        this.app.submitAnswer(answer);
      }
    };
  }

  updateTimer(time) {
    if (!this.timerEl) {
      this.timerEl = this.containerEl.querySelector("#timer");
    }
    if (!this.timerEl) return;

    this.timerEl.textContent = `${time} s`;
    const badge = this.timerBadgeEl || this.containerEl.querySelector("#timerBadge");
    if (badge) {
      if (time <= 5) {
        badge.classList.add("warning");
      } else {
        badge.classList.remove("warning");
      }
    }
  }

  revealAnswer(question, selectedAnswer, isCorrect, score) {
    if (!this.answersEl) return;

    this.answersEl.querySelectorAll(".answer-btn").forEach((btn) => {
      btn.classList.add("disabled");
      const answerIndex = parseInt(btn.dataset.index, 10);
      const answer = question.answers[answerIndex];

      if (answer === question.correct) {
        btn.classList.add("correct-reveal");
      }

      if (answer === selectedAnswer) {
        btn.classList.add(isCorrect ? "correct" : "wrong");
      }
    });

    const scoreValue = this.containerEl.querySelector("#scoreValue");
    if (scoreValue) {
      scoreValue.textContent = String(score);
    }
  }

  showTimeUp() {
    const card = this.containerEl.querySelector(".question-card");
    if (!card || card.querySelector(".time-up-message")) return;

    const message = document.createElement("div");
    message.className = "time-up-message";
    message.textContent = "Time up!";

    const answersGrid = card.querySelector(".answers-grid");
    if (answersGrid) {
      card.insertBefore(message, answersGrid);
    } else {
      card.appendChild(message);
    }
  }

  showResult(score, total, settings) {
    document.onkeydown = null;
    const percent = total ? Math.round((score / total) * 100) : 0;
    const playerName = settings?.playerName || "Player";
    const entry = {
      id: `${Date.now()}-${Math.floor(Math.random() * 1000000)}`,
      name: playerName,
      score,
      total,
      percent,
      ts: Date.now()
    };

    let leaderboard = [];
    try {
      const stored = JSON.parse(localStorage.getItem("quizmaster_leaderboard"));
      if (Array.isArray(stored)) {
        leaderboard = stored;
      }
    } catch (err) {
      leaderboard = [];
    }

    leaderboard.push(entry);
    leaderboard.sort((a, b) => {
      if (b.percent !== a.percent) return b.percent - a.percent;
      if (b.score !== a.score) return b.score - a.score;
      return a.ts - b.ts;
    });
    leaderboard = leaderboard.slice(0, 3);

    const isHighScore = leaderboard.length > 0 && leaderboard[0].id === entry.id;
    try {
      localStorage.setItem("quizmaster_leaderboard", JSON.stringify(leaderboard));
    } catch (err) {
     
    }

    const leaderboardItems = leaderboard.map((item, index) => {
      const rankClass = index === 0 ? "gold" : index === 1 ? "silver" : "bronze";
      return `
        <li class="leaderboard-item ${rankClass}">
          <span class="leaderboard-rank">#${index + 1}</span>
          <span class="leaderboard-name">${escapeHtml(item.name || "Player")}</span>
          <span class="leaderboard-score">${item.percent}%</span>
        </li>
      `;
    }).join("");

    const highScoreBadge = isHighScore
      ? `<div class="new-record-badge"><i class="fa-solid fa-star"></i> New High Score!</div>`
      : "";

    this.containerEl.innerHTML = `
      <div class="game-card results-card">
        <div class="results-title">Quiz Complete!</div>
        <div class="results-score-display">${score} / ${total}</div>
        <div class="results-percentage">${percent}% Accuracy</div>
        ${highScoreBadge}
        <div class="leaderboard">
          <div class="leaderboard-title">
            <i class="fa-solid fa-trophy"></i> Leaderboard
          </div>
          <ul class="leaderboard-list">
            ${leaderboardItems}
          </ul>
        </div>
        <div class="action-buttons">
          <button class="btn-restart" id="restartBtn">
            <i class="fa-solid fa-rotate-right"></i> Play Again
          </button>
        </div>
      </div>
    `;

    const restartBtn = this.containerEl.querySelector("#restartBtn");
    if (restartBtn) {
      restartBtn.addEventListener("click", () => this.app.restart());
    }
  }

  showError(message) {
    document.onkeydown = null;
    this.containerEl.innerHTML = `
      <div class="game-card error-card">
        <div class="error-icon"><i class="fa-solid fa-triangle-exclamation"></i></div>
        <div class="error-title">Something went wrong</div>
        <div class="error-message">${escapeHtml(message)}</div>
        <div class="action-buttons">
          <button class="btn-restart" id="retryBtn">
            <i class="fa-solid fa-arrow-left"></i> Back to Setup
          </button>
        </div>
      </div>
    `;

    const retryBtn = this.containerEl.querySelector("#retryBtn");
    if (retryBtn) {
      retryBtn.addEventListener("click", () => {
        this.showSetup();
        this.clearBoard();
      });
    }
  }
}

class Timer {
  constructor(seconds, onEnd, onTick) {
    this.time = seconds;
    this.onEnd = onEnd;
    this.onTick = onTick;
    this.interval = null;
  }

  start() {
    if (this.interval) {
      clearInterval(this.interval);
    }

    if (this.onTick) {
      this.onTick(this.time);
    }

    this.interval = setInterval(() => {
      this.time--;
      if (this.onTick) {
        this.onTick(this.time);
      }

      if (this.time <= 0) {
        this.stop();
        if (this.onEnd) {
          this.onEnd();
        }
      }
    }, 1000);
  }

  stop() {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
  }
}

class SoundManager {
  constructor() {
    this.audioContext = null;
    this.correct = new Audio("correct.mp3");
    this.wrong = new Audio("wrong.mp3");
    this.win = new Audio("win.mp3");
    this.lose = new Audio("lose.mp3");
    this.correct.volume = 0.5;
    this.wrong.volume = 0.5;
    this.win.volume = 0.6;
    this.lose.volume = 0.6;
  }

  getContext() {
    if (!this.audioContext) {
      this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
    }
    return this.audioContext;
  }

  playTone({ frequency, duration, type }) {
    const ctx = this.getContext();
    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gainNode.gain.setValueAtTime(0.0001, ctx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + 0.02);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);

    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    oscillator.start();
    oscillator.stop(ctx.currentTime + duration + 0.02);
  }

  playToneSequence(tones) {
    let offset = 0;
    tones.forEach((tone) => {
      setTimeout(() => {
        this.playTone(tone);
      }, offset);
      offset += Math.max(0, tone.duration * 1000 + 40);
    });
  }

  playCorrect() {
    this.correct.play().catch(() => {
      this.playTone({ frequency: 740, duration: 0.18, type: "sine" });
    });
  }

  playWrong() {
    this.wrong.play().catch(() => {
      this.playTone({ frequency: 220, duration: 0.25, type: "sawtooth" });
    });
  }

  playWin() {
    this.win.play().catch(() => {
      this.playToneSequence([
        { frequency: 523, duration: 0.14, type: "sine" },
        { frequency: 659, duration: 0.14, type: "sine" },
        { frequency: 784, duration: 0.18, type: "sine" }
      ]);
    });
  }

  playLose() {
    this.lose.play().catch(() => {
      this.playToneSequence([
        { frequency: 392, duration: 0.18, type: "triangle" },
        { frequency: 330, duration: 0.18, type: "triangle" },
        { frequency: 262, duration: 0.22, type: "triangle" }
      ]);
    });
  }
}

const app = new QuizApp();

document.getElementById("startQuiz").addEventListener("click", () => {
  const categoryLabel = document
    .querySelector("#categorySelect .custom-select-text")
    ?.textContent?.trim() || "Random Category";
  const difficultyLabel = document
    .querySelector("#difficultySelect .custom-select-text")
    ?.textContent?.trim() || "Easy Mode";
  const playerName = document.getElementById("playerName").value.trim();

  const settings = {
    amount: document.getElementById("questionsNumber").value,
    difficulty: document.getElementById("difficultyOptions").value,
    category: document.getElementById("categoryMenu").value,
    categoryLabel,
    difficultyLabel,
    playerName: playerName || "Player"
  };

  app.start(settings);
});


class UIControls {
  constructor() {
    this.init();
  }

  init() {
    this.initCustomSelects();
    this.initNumberInputs();
    this.initClickOutside();
  }

  initCustomSelects() {
    document.querySelectorAll('.custom-select').forEach(select => {
      const trigger = select.querySelector('.custom-select-trigger');
      const options = select.querySelectorAll('.custom-select-option');
      const hiddenInput = select.parentElement.querySelector('input[type="hidden"]');
      const textSpan = trigger.querySelector('.custom-select-text');
      const iconSpan = trigger.querySelector('.custom-select-icon');

      trigger.addEventListener('click', (e) => {
        e.stopPropagation();
        document.querySelectorAll('.custom-select.open').forEach(s => {
          if (s !== select) s.classList.remove('open');
        });
        select.classList.toggle('open');
      });

      options.forEach(option => {
        option.addEventListener('click', () => {
          const value = option.dataset.value;
          const icon = option.querySelector('i')?.outerHTML || '';
          const text = option.textContent.trim();

          select.dataset.value = value;
          if (hiddenInput) hiddenInput.value = value;
          textSpan.textContent = text;
          iconSpan.innerHTML = icon;

          options.forEach(o => o.classList.remove('selected'));
          option.classList.add('selected');
          select.classList.remove('open');
        });
      });
    });
  }

  initNumberInputs() {
    document.querySelectorAll('.number-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const wrapper = btn.closest('.number-input-wrapper');
        const input = wrapper.querySelector('input[type="number"]');
        const min = parseInt(input.min) || 1;
        const max = parseInt(input.max) || 50;
        let value = parseInt(input.value) || min;

        if (btn.dataset.action === 'increment' && value < max) {
          input.value = value + 1;
        } 
        if (btn.dataset.action === 'decrement' && value > min) {
          input.value = value - 1;
        }
      });
    });
  }

  initClickOutside() {
    document.addEventListener('click', () => {
      document.querySelectorAll('.custom-select.open')
        .forEach(s => s.classList.remove('open'));
    });
  }
}


document.addEventListener('DOMContentLoaded', () => {
  new UIControls();
});
