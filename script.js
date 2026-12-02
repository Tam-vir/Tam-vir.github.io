const year = document.querySelector("#year");
if (year) year.textContent = String(new Date().getFullYear());

const revealItems = document.querySelectorAll(".reveal");
const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

if (prefersReducedMotion || !("IntersectionObserver" in window)) {
  revealItems.forEach((item) => item.classList.add("is-visible"));
} else {
  const revealObserver = new IntersectionObserver(
    (entries, observer) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12, rootMargin: "0px 0px -36px 0px" },
  );

  revealItems.forEach((item) => revealObserver.observe(item));
}

if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
  const cursorGlow = document.querySelector(".cursor-glow");

  window.addEventListener(
    "pointermove",
    (event) => {
      document.body.classList.add("pointer-active");
      cursorGlow.style.left = `${event.clientX}px`;
      cursorGlow.style.top = `${event.clientY}px`;
    },
    { passive: true },
  );
}

const socialDialog = document.querySelector("#social-dialog");
const openSocialsButton = document.querySelector("[data-open-socials]");
const closeSocialsButton = document.querySelector("[data-close-socials]");
const socialDialogStatus = document.querySelector("#social-dialog-status");
const linkedInPlaceholder = document.querySelector("[data-linkedin-placeholder]");
const discordCopyButton = document.querySelector("[data-copy-discord]");

openSocialsButton.addEventListener("click", () => socialDialog.showModal());
closeSocialsButton.addEventListener("click", () => socialDialog.close());

socialDialog.addEventListener("click", (event) => {
  if (event.target === socialDialog) socialDialog.close();
});

socialDialog.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    socialDialog.close();
  }
});

linkedInPlaceholder.addEventListener("click", (event) => {
  event.preventDefault();
  socialDialogStatus.textContent = "Add your LinkedIn URL to this link in index.html.";
});

discordCopyButton.addEventListener("click", async () => {
  if (!navigator.clipboard?.writeText) {
    socialDialogStatus.textContent = "Clipboard unavailable — Discord username: tamvir";
    return;
  }

  try {
    await navigator.clipboard.writeText(discordCopyButton.dataset.copyDiscord);
    socialDialogStatus.textContent = "Copied Discord username: tamvir.";
  } catch {
    socialDialogStatus.textContent = "Could not copy — Discord username: tamvir.";
  }
});

const cpuEditor = document.querySelector("#cpu-code");
const cpuEditorWrap = document.querySelector(".cpu-editor-wrap");
const highlightedCode = document.querySelector("#cpu-highlighted-code");
const cpuRunButton = document.querySelector("#cpu-run");
const cpuPauseButton = document.querySelector("#cpu-pause");
const cpuResetButton = document.querySelector("#cpu-reset");
const cpuStatus = document.querySelector("#cpu-status");
const cpuStatusText = cpuStatus.querySelector("span");
const cpuProgramCounter = document.querySelector("#cpu-pc");
const cpuCurrentInstruction = document.querySelector("#cpu-current-instruction");
const cpuOutputDecimal = document.querySelector("#cpu-output-decimal");
const cpuOutputHex = document.querySelector("#cpu-output-hex");
const cpuOutputBinary = document.querySelector("#cpu-output-binary");
const cpuRegisters = new Uint8Array(8);
const registerCells = [...document.querySelectorAll(".register-cell")];
const ledBits = [...document.querySelectorAll(".led-bit")];
const instructionArities = new Map([
  ["ADD", 3],
  ["SUB", 3],
  ["AND", 3],
  ["OR", 3],
  ["XOR", 3],
  ["SHLI", 3],
  ["SHRI", 3],
  ["ROLI", 3],
  ["RORI", 3],
  ["NOT", 2],
  ["ADDI", 3],
  ["LDI", 2],
  ["JUMP", 1],
  ["BEQ", 3],
  ["BNE", 3],
  ["BGE", 3],
  ["BLT", 3],
]);
const cpuPrograms = new Map([
  ["count", cpuEditor.value],
  ["orbit", `; one led circles the output bus.
ldi r4, 0b00000001

loop:
roli r4, r4, 1
jump loop`],
  ["scanner", `; two leds sweep back and forth across the output.
ldi r4, 0b00000011
ldi r5, 0b11000000
ldi r6, 0b00000011

left:
shli r4, r4, 1
beq r4, r5, right
jump left

right:
shri r4, r4, 1
beq r4, r6, left
jump right`],
]);
const cpuProgramButtons = [...document.querySelectorAll(".cpu-program-tab")];
const branchInstructions = new Set(["BEQ", "BNE", "BGE", "BLT"]);
let cpuProgram = [];
let compiledSource = null;
let programCounter = 0;
let executionTimer = null;

function escapeHtml(text) {
  const escapedCharacters = { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" };
  return text.replace(/[&<>"']/g, (character) => escapedCharacters[character]);
}

function highlightCpuSource(source) {
  const opcodes = [...instructionArities.keys()].map((opcode) => opcode.toLowerCase()).join("|");
  const tokenPattern = new RegExp(
    String.raw`(;[^\n]*|//[^\n]*|^[\t ]*[a-z_][a-z0-9_]*:|\b(?:${opcodes})\b|\br[0-7]\b|\b(?:0b[01]+|0x[0-9a-f]+|[0-9]+)\b|\b[a-z_][a-z0-9_]*\b)`,
    "gim",
  );
  let html = "";
  let previousIndex = 0;

  for (const match of source.matchAll(tokenPattern)) {
    const token = match[0];
    let tokenClass = "syntax-symbol";
    if (token.startsWith(";") || token.startsWith("//")) tokenClass = "syntax-comment";
    else if (token.trim().endsWith(":")) tokenClass = "syntax-label";
    else if (instructionArities.has(token.toUpperCase())) tokenClass = "syntax-opcode";
    else if (/^r[0-7]$/i.test(token)) tokenClass = "syntax-register";
    else if (/^(?:0b[01]+|0x[0-9a-f]+|[0-9]+)$/i.test(token)) tokenClass = "syntax-number";

    html += escapeHtml(source.slice(previousIndex, match.index));
    html += `<span class="${tokenClass}">${escapeHtml(token)}</span>`;
    previousIndex = match.index + token.length;
  }

  return html + escapeHtml(source.slice(previousIndex));
}

function syncHighlightScroll() {
  highlightedCode.style.transform = `translate(${-cpuEditor.scrollLeft}px, ${-cpuEditor.scrollTop}px)`;
}

function updateSyntaxHighlight() {
  highlightedCode.innerHTML = highlightCpuSource(cpuEditor.value);
  cpuEditorWrap.classList.add("syntax-ready");
  syncHighlightScroll();
}

function assembleCpu(source) {
  const rawInstructions = [];
  const labels = new Map();
  const sourceLines = source.split(/\r?\n/);

  sourceLines.forEach((sourceLine, lineIndex) => {
    let text = sourceLine.replace(/;.*/, "").replace(/\/\/.*/, "").trim();
    if (!text) return;

    const labelMatch = text.match(/^([A-Za-z_][A-Za-z0-9_]*):(?:\s*(.*))?$/);
    if (labelMatch) {
      const label = labelMatch[1].toUpperCase();
      if (labels.has(label)) {
        throw new Error(`Line ${lineIndex + 1}: duplicate label "${labelMatch[1]}".`);
      }
      labels.set(label, rawInstructions.length);
      text = (labelMatch[2] || "").trim();
      if (!text) return;
    }

    const [operation, ...operands] = text.replace(/,/g, " ").split(/\s+/);
    rawInstructions.push({ operation: operation.toUpperCase(), operands, lineIndex });
  });

  if (rawInstructions.length === 0) throw new Error("Program is empty.");

  const program = rawInstructions.map(({ operation, operands, lineIndex }) => {
    const lineNumber = lineIndex + 1;
    const arity = instructionArities.get(operation);
    if (arity === undefined) {
      throw new Error(`Line ${lineNumber}: unknown instruction "${operation}".`);
    }
    if (operands.length !== arity) {
      throw new Error(`Line ${lineNumber}: ${operation} expects ${arity} operand${arity === 1 ? "" : "s"}.`);
    }

    const parseRegister = (operand) => {
      const match = operand.match(/^R([0-7])$/i);
      if (!match) throw new Error(`Line ${lineNumber}: "${operand}" is not a register (use R0–R7).`);
      return Number(match[1]);
    };
    const parseImmediate = (operand, minimum, maximum) => {
      const value = Number(operand);
      if (!Number.isInteger(value) || value < minimum || value > maximum) {
        throw new Error(`Line ${lineNumber}: immediate must be between ${minimum} and ${maximum}.`);
      }
      return value;
    };
    const parseLabel = (operand) => {
      const address = labels.get(operand.toUpperCase());
      if (address === undefined) throw new Error(`Line ${lineNumber}: label "${operand}" not found.`);
      return address;
    };

    let args;
    if (["ADD", "SUB", "AND", "OR", "XOR"].includes(operation) || operation === "NOT") {
      args = operands.map(parseRegister);
    } else if (["SHLI", "SHRI", "ROLI", "RORI"].includes(operation)) {
      args = [parseRegister(operands[0]), parseRegister(operands[1]), parseImmediate(operands[2], 0, 7)];
    } else if (operation === "ADDI") {
      args = [parseRegister(operands[0]), parseRegister(operands[1]), parseImmediate(operands[2], -128, 127)];
    } else if (operation === "LDI") {
      args = [parseRegister(operands[0]), parseImmediate(operands[1], 0, 255)];
    } else if (operation === "JUMP") {
      args = [parseLabel(operands[0])];
    } else if (branchInstructions.has(operation)) {
      args = [parseRegister(operands[0]), parseRegister(operands[1]), parseLabel(operands[2])];
    }

    return {
      operation,
      args,
      lineIndex,
      text: `${operation.toLowerCase()} ${operands.join(", ").toLowerCase()}`,
    };
  });

  return program;
}

function setCpuStatus(message, state) {
  cpuStatus.dataset.state = state;
  cpuStatusText.textContent = message;
}

function updateCpuDisplay(instruction = null, executedPc = null) {
  const output = cpuRegisters[4];
  cpuOutputDecimal.textContent = String(output).padStart(2, "0");
  cpuOutputHex.textContent = `0x${output.toString(16).padStart(2, "0").toUpperCase()}`;
  cpuOutputBinary.textContent = output.toString(2).padStart(8, "0");
  cpuProgramCounter.textContent = String(programCounter).padStart(3, "0");

  registerCells.forEach((cell) => {
    const index = Number(cell.dataset.register);
    cell.querySelector("strong").textContent = cpuRegisters[index].toString(16).padStart(2, "0").toUpperCase();
  });
  ledBits.forEach((bit) => {
    const mask = 1 << Number(bit.dataset.bit);
    bit.classList.toggle("is-on", (output & mask) !== 0);
  });

  cpuCurrentInstruction.textContent = instruction
    ? `${String(executedPc).padStart(3, "0")} · ${instruction.text}`
    : "READY";
}

function loadCpuProgram() {
  try {
    cpuProgram = assembleCpu(cpuEditor.value);
    compiledSource = cpuEditor.value;
    cpuRegisters.fill(0);
    programCounter = 0;
    updateCpuDisplay();
    setCpuStatus(`READY / ${cpuProgram.length} INSTRUCTIONS`, "ready");
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Assembly failed.";
    setCpuStatus(`ASSEMBLY ERROR / ${message}`, "error");
    cpuCurrentInstruction.textContent = "ASSEMBLY ERROR";
    return false;
  }
}

function pauseCpu() {
  if (executionTimer !== null) {
    window.clearInterval(executionTimer);
    executionTimer = null;
  }
  cpuRunButton.disabled = false;
  cpuPauseButton.disabled = true;
}

function executeCpuInstruction() {
  const instruction = cpuProgram[programCounter];
  if (!instruction) {
    pauseCpu();
    setCpuStatus("HALTED / END OF PROGRAM", "paused");
    return;
  }

  const executingPc = programCounter;
  const [first, second, third] = instruction.args;
  let nextPc = programCounter + 1;

  switch (instruction.operation) {
    case "ADD":
      cpuRegisters[first] = cpuRegisters[second] + cpuRegisters[third];
      break;
    case "SUB":
      cpuRegisters[first] = cpuRegisters[second] - cpuRegisters[third];
      break;
    case "AND":
      cpuRegisters[first] = cpuRegisters[second] & cpuRegisters[third];
      break;
    case "OR":
      cpuRegisters[first] = cpuRegisters[second] | cpuRegisters[third];
      break;
    case "XOR":
      cpuRegisters[first] = cpuRegisters[second] ^ cpuRegisters[third];
      break;
    case "SHLI": {
      const value = cpuRegisters[second];
      cpuRegisters[first] = (value << third) & 0xff;
      break;
    }
    case "SHRI": {
      const value = cpuRegisters[second];
      cpuRegisters[first] = value >>> third;
      break;
    }
    case "ROLI": {
      const value = cpuRegisters[second];
      cpuRegisters[first] = ((value << third) | (value >>> (8 - third))) & 0xff;
      break;
    }
    case "RORI": {
      const value = cpuRegisters[second];
      cpuRegisters[first] = ((value >>> third) | (value << (8 - third))) & 0xff;
      break;
    }
    case "NOT":
      cpuRegisters[first] = ~cpuRegisters[second];
      break;
    case "ADDI":
      cpuRegisters[first] = cpuRegisters[second] + third;
      break;
    case "LDI":
      cpuRegisters[first] = second;
      break;
    case "JUMP":
      nextPc = first;
      break;
    case "BEQ":
      if (cpuRegisters[first] === cpuRegisters[second]) nextPc = third;
      break;
    case "BNE":
      if (cpuRegisters[first] !== cpuRegisters[second]) nextPc = third;
      break;
    case "BGE":
      if (cpuRegisters[first] >= cpuRegisters[second]) nextPc = third;
      break;
    case "BLT":
      if (cpuRegisters[first] < cpuRegisters[second]) nextPc = third;
      break;
  }

  programCounter = nextPc;
  updateCpuDisplay(instruction, executingPc);
  if (programCounter >= cpuProgram.length) {
    pauseCpu();
    setCpuStatus("HALTED / END OF PROGRAM", "paused");
  }
}

cpuRunButton.addEventListener("click", () => {
  if (compiledSource !== cpuEditor.value || programCounter >= cpuProgram.length) {
    if (!loadCpuProgram()) return;
  }
  if (executionTimer !== null) return;

  cpuRunButton.disabled = true;
  cpuPauseButton.disabled = false;
  setCpuStatus(`RUNNING / PC ${String(programCounter).padStart(3, "0")}`, "running");
  executionTimer = window.setInterval(executeCpuInstruction, 180);
});

cpuPauseButton.addEventListener("click", () => {
  pauseCpu();
  setCpuStatus("PAUSED / PRESS RUN TO RESUME", "paused");
});

cpuResetButton.addEventListener("click", () => {
  pauseCpu();
  loadCpuProgram();
});

cpuEditor.addEventListener("input", () => {
  const selectionStart = cpuEditor.selectionStart;
  const selectionEnd = cpuEditor.selectionEnd;
  const lowercaseSource = cpuEditor.value.toLowerCase();
  if (lowercaseSource !== cpuEditor.value) {
    cpuEditor.value = lowercaseSource;
    cpuEditor.setSelectionRange(selectionStart, selectionEnd);
  }
  updateSyntaxHighlight();
  if (executionTimer === null) setCpuStatus("CODE EDITED / PRESS RUN", "ready");
});

cpuEditor.addEventListener("scroll", syncHighlightScroll);
cpuProgramButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const source = cpuPrograms.get(button.dataset.program);
    if (source === undefined) throw new Error(`Unknown CPU sample "${button.dataset.program}".`);

    pauseCpu();
    cpuEditor.value = source;
    updateSyntaxHighlight();
    loadCpuProgram();
    cpuProgramButtons.forEach((programButton) => {
      const selected = programButton === button;
      programButton.classList.toggle("is-active", selected);
      programButton.setAttribute("aria-pressed", String(selected));
    });
  });
});
updateSyntaxHighlight();
loadCpuProgram();
