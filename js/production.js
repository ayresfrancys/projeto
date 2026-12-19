// Dados da produção, horários, pausas e rodapé.
import { $ } from "./core.js";

function localDateValue(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function localTimeValue(date = new Date()) {
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

function selectActionPrior(value) {
  document.getElementById("actionPrior").value = value;
  atualizarInfoUsuario();
}

function selectWeighUpRoom(value) {
  document.getElementById("weighUpRoom").value = value;
  atualizarInfoUsuario();
}

function setToday() {
  $("#workDate").value = localDateValue();
  atualizarInfoUsuario();
}

function setCurrentTime(fieldId) {
  const now = new Date();
  if (!$("#workDate").value) $("#workDate").value = localDateValue(now);
  $("#" + fieldId).value = localTimeValue(now);
  calculateTotalTime();
  atualizarInfoUsuario();
}

function calculateTotalTime() {
  const start = $("#startTime").value;
  const finish = $("#finishTime").value;
  if (!start || !finish) {
    $("#totalTime").value = "";
    $("#breakTime").value = "";
    return;
  }

  const toMinutes = (value) => {
    const [h, m] = value.split(":").map(Number);
    return h * 60 + m;
  };
  const startMinute = toMinutes(start);
  let finishMinute = toMinutes(finish);
  if (finishMinute < startMinute) finishMinute += 24 * 60; 

  const grossDuration = finishMinute - startMinute;
  const breakWindows = [
    { name: "Break 1", start: 10 * 60 + 15, end: 10 * 60 + 30 }, 
    { name: "Break 2", start: 13 * 60 + 30, end: 14 * 60 }, 
  ];
  let breakMinutes = 0;
  const usedBreaks = [];

 
  const firstDay = Math.floor(startMinute / 1440);
  const lastDay = Math.floor(finishMinute / 1440);
  for (let day = firstDay; day <= lastDay; day++) {
    for (const pause of breakWindows) {
      const pauseStart = day * 1440 + pause.start;
      const pauseEnd = day * 1440 + pause.end;
      const overlapStart = Math.max(startMinute, pauseStart);
      const overlapEnd = Math.min(finishMinute, pauseEnd);
      const overlap = Math.max(0, overlapEnd - overlapStart);
      if (overlap > 0) {
        breakMinutes += overlap;
        if (!usedBreaks.some((item) => item.name === pause.name)) {
          usedBreaks.push({
            name: pause.name,
            start: Math.max(pause.start, overlapStart - day * 1440),
            end: Math.min(pause.end, overlapEnd - day * 1440),
            minutes: overlap,
          });
        }
      }
    }
  }

  const formatTime = (minute) =>
    `${String(Math.floor(minute / 60) % 24).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
  $("#breakTime").value = usedBreaks.length
    ? usedBreaks
        .map(
          (pause) =>
            `${pause.name} (${formatTime(pause.start)}–${formatTime(pause.end)}, ${pause.minutes} min)`,
        )
        .join("; ")
    : "No break used";

  const netDuration = Math.max(0, grossDuration - breakMinutes);
  const hours = Math.floor(netDuration / 60);
  const minutes = netDuration % 60;
  $("#totalTime").value = `${hours}h ${String(minutes).padStart(2, "0")}m`;
}

export function atualizarInfoUsuario() {
  const fields = [
    ["Room", "weighUpRoom"],
    ["Date", "workDate"],
    ["Action", "actionPrior"],
    ["Weighed up by", "weighedUpBy"],
    ["Start", "startTime"],
    ["Finish", "finishTime"],
    ["Total time", "totalTime"],
    ["Mixes/cycle", "totalMixes"],
    ["Break", "breakTime"],
    ["Changeover", "changeoverNotes"],
  ];
  const parts = fields
    .map(([label, id]) => {
      const value = document.getElementById(id).value.trim();
      return value ? `${label}: ${value}` : "";
    })
    .filter(Boolean);
  $("#infoUsuarioRodape").textContent = parts.length
    ? parts.join(" • ")
    : "Enter production details above";
}

const detailIds = [
  "weighUpRoom",
  "workDate",
  "actionPrior",
  "weighedUpBy",
  "startTime",
  "finishTime",
  "totalTime",
  "totalMixes",
  "breakTime",
  "changeoverNotes",
];
export function getDetails() {
  return Object.fromEntries(
    detailIds.map((id) => [id, document.getElementById(id).value]),
  );
}
export function setDetails(d) {
  for (const id of detailIds) document.getElementById(id).value = d[id] || "";
  for (const [name, id] of [
    ["roomChoice", "weighUpRoom"],
    ["actionPriorChoice", "actionPrior"],
  ])
    document
      .querySelectorAll('input[name="' + name + '"]')
      .forEach((r) => (r.checked = r.value === d[id]));
  atualizarInfoUsuario();
}

export function initProductionEvents() {
  document.querySelectorAll('input[name="roomChoice"]').forEach((radio) =>
    radio.addEventListener("change", () => selectWeighUpRoom(radio.value)));
  document.querySelectorAll('input[name="actionPriorChoice"]').forEach((radio) =>
    radio.addEventListener("change", () => selectActionPrior(radio.value)));
  for (const id of ["weighedUpBy", "workDate", "totalMixes", "changeoverNotes"]) {
    $("#" + id).addEventListener("input", atualizarInfoUsuario);
  }
  for (const id of ["startTime", "finishTime"]) {
    $("#" + id).addEventListener("input", () => {
      calculateTotalTime();
      atualizarInfoUsuario();
    });
  }
  $("[data-today]").addEventListener("click", setToday);
  document.querySelectorAll("[data-current-time]").forEach((button) =>
    button.addEventListener("click", () => setCurrentTime(button.dataset.currentTime)));
}
