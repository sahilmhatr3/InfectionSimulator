const HOST_PASSWORD = "hostlogin";

const showLoginBtn = document.getElementById("showLoginBtn");
const loginForm = document.getElementById("loginForm");
const hostPasswordInput = document.getElementById("hostPassword");
const loginStatus = document.getElementById("loginStatus");

const studentJoinForm = document.getElementById("studentJoinForm");
const studentJoinSection = document.getElementById("studentJoinSection");
const studentNameInput = document.getElementById("studentNameInput");
const studentRoomCodeInput = document.getElementById("studentRoomCodeInput");
const joinedControls = document.getElementById("joinedControls");
const joinedSummary = document.getElementById("joinedSummary");
const leaveRoomBtn = document.getElementById("leaveRoomBtn");
const studentStatus = document.getElementById("studentStatus");
const studentRoomDisplay = document.getElementById("studentRoomDisplay");
const waitingState = document.getElementById("waitingState");
const infectedState = document.getElementById("infectedState");
const safeState = document.getElementById("safeState");

const hostDashboard = document.getElementById("hostDashboard");
const participantsSection = document.getElementById("participantsSection");
const resultsSection = document.getElementById("resultsSection");
const roomCodeInput = document.getElementById("roomCodeInput");
const infectCountInput = document.getElementById("infectCountInput");
const createRoomBtn = document.getElementById("createRoomBtn");
const infectBtn = document.getElementById("infectBtn");
const revealBtn = document.getElementById("revealBtn");
const resetBtn = document.getElementById("resetBtn");
const resetInfectionBtn = document.getElementById("resetInfectionBtn");
const joinedCount = document.getElementById("joinedCount");
const joinUrlLink = document.getElementById("joinUrlLink");
const qrcodeContainer = document.getElementById("qrcode");
const participantsList = document.getElementById("participantsList");
const infectedList = document.getElementById("infectedList");

let currentRoomCode = "";
let hostParticipantsChannel = null;
let hostRoomChannel = null;
let studentParticipantChannel = null;
let studentRoomChannel = null;
let hostAuthed = false;
let activeStudentRoomCode = "";
let studentId = "";
let currentStudentState = "none";
let hasAssignedInfection = false;
let studentJoined = false;
let joinedStudentName = "";
let roomAlreadyCreatedOnce = false;

function randomRoomCode() {
  return Math.random().toString(36).slice(2, 6).toUpperCase();
}

function normalizeRoomCode(value) {
  return (value || "").trim().toUpperCase();
}

function validRoomCode(value) {
  return /^[A-Z0-9]{4}$/.test(value);
}

function setAuthedUI() {
  hostDashboard.classList.toggle("hidden", !hostAuthed);
  participantsSection.classList.toggle("hidden", !hostAuthed);
  studentJoinSection.classList.toggle("hidden", hostAuthed);
  if (hostAuthed) {
    waitingState.classList.add("hidden");
    infectedState.classList.add("hidden");
    safeState.classList.add("hidden");
  } else if (currentStudentState !== "none") {
    setStudentState(currentStudentState);
  }
  if (!hostAuthed) {
    resultsSection.classList.add("hidden");
    showLoginBtn.textContent = "Host Login";
  } else {
    showLoginBtn.textContent = "Host Mode";
    loginForm.classList.add("hidden");
  }
}

function updateStudentJoinUI() {
  studentJoinForm.classList.toggle("hidden", studentJoined);
  joinedControls.classList.toggle("hidden", !studentJoined || hostAuthed);
  if (studentJoined) {
    joinedSummary.textContent = `Joined as ${joinedStudentName} in room ${activeStudentRoomCode}`;
  } else {
    joinedSummary.textContent = "";
  }
}

function setStudentState(state) {
  currentStudentState = state;
  waitingState.classList.add("hidden");
  infectedState.classList.add("hidden");
  safeState.classList.add("hidden");
  if (hostAuthed) {
    return;
  }
  if (state === "waiting") {
    waitingState.classList.remove("hidden");
  } else if (state === "infected") {
    infectedState.classList.remove("hidden");
  } else if (state === "uninfected") {
    safeState.classList.remove("hidden");
  }
}

function getSessionStudentId(roomCode) {
  const key = `student_id_${roomCode}`;
  const existing = sessionStorage.getItem(key);
  if (existing) {
    return existing;
  }
  const generated = crypto.randomUUID();
  sessionStorage.setItem(key, generated);
  return generated;
}

function renderParticipantList(rows) {
  participantsList.innerHTML = "";
  rows.forEach((row) => {
    const li = document.createElement("li");
    li.textContent = row.student_name || row.student_id;
    participantsList.appendChild(li);
  });
}

function renderInfectedList(rows) {
  infectedList.innerHTML = "";
  if (!rows.length) {
    const li = document.createElement("li");
    li.textContent = "No one is infected yet.";
    infectedList.appendChild(li);
    return;
  }
  rows.forEach((row) => {
    const li = document.createElement("li");
    li.textContent = row.student_name || row.student_id;
    infectedList.appendChild(li);
  });
}

async function loadParticipants() {
  if (!currentRoomCode) {
    return [];
  }
  const { data, error } = await supabaseClient
    .from("participants")
    .select("student_id,student_name,status")
    .eq("room_code", currentRoomCode)
    .order("joined_at", { ascending: true });

  if (error) {
    loginStatus.textContent = `Failed loading participants: ${error.message}`;
    return [];
  }

  joinedCount.textContent = String(data.length);
  renderParticipantList(data);
  return data;
}

function clearHostSubscriptions() {
  if (hostParticipantsChannel) {
    supabaseClient.removeChannel(hostParticipantsChannel);
    hostParticipantsChannel = null;
  }
  if (hostRoomChannel) {
    supabaseClient.removeChannel(hostRoomChannel);
    hostRoomChannel = null;
  }
}

function clearStudentSubscriptions() {
  if (studentParticipantChannel) {
    supabaseClient.removeChannel(studentParticipantChannel);
    studentParticipantChannel = null;
  }
  if (studentRoomChannel) {
    supabaseClient.removeChannel(studentRoomChannel);
    studentRoomChannel = null;
  }
}

function subscribeForHostRoom(roomCode) {
  clearHostSubscriptions();
  hostParticipantsChannel = supabaseClient
    .channel(`participants-${roomCode}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "participants",
        filter: `room_code=eq.${roomCode}`,
      },
      async () => {
        await loadParticipants();
      }
    )
    .subscribe();

  hostRoomChannel = supabaseClient
    .channel(`rooms-${roomCode}`)
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "rooms",
        filter: `code=eq.${roomCode}`,
      },
      (payload) => {
        if (payload.new.state === "waiting") {
          resultsSection.classList.add("hidden");
          infectedList.innerHTML = "";
        }
      }
    )
    .subscribe();
}

async function createRoom() {
  const normalizedCode = normalizeRoomCode(roomCodeInput.value);
  const infectCount = Number(infectCountInput.value);

  if (!validRoomCode(normalizedCode)) {
    loginStatus.textContent = "Room code must be exactly 4 letters or numbers.";
    return;
  }

  if (!Number.isFinite(infectCount) || infectCount < 0) {
    loginStatus.textContent = "Infected count must be 0 or greater.";
    return;
  }

  if (roomAlreadyCreatedOnce) {
    const proceed = window.confirm(
      "This room is already created. Clicking Create Room again will reset the room and remove everyone who joined. Do you want to continue?"
    );
    if (!proceed) {
      loginStatus.textContent = "Create room cancelled.";
      return;
    }
  }

  roomCodeInput.value = normalizedCode;
  currentRoomCode = normalizedCode;

  await supabaseClient.from("participants").delete().eq("room_code", currentRoomCode);
  await supabaseClient.from("rooms").delete().eq("code", currentRoomCode);

  const { error: roomError } = await supabaseClient.from("rooms").insert({
    code: currentRoomCode,
    host_id: "simple-host",
    infect_count: infectCount,
    state: "waiting",
  });
  if (roomError) {
    loginStatus.textContent = `Create room failed: ${roomError.message}`;
    return;
  }

  infectBtn.disabled = false;
  revealBtn.disabled = true;
  resetBtn.disabled = false;
  resetInfectionBtn.disabled = false;
  hasAssignedInfection = false;
  loginStatus.textContent = `Room ${currentRoomCode} ready.`;
  resultsSection.classList.add("hidden");

  const joinUrl = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(
    currentRoomCode
  )}`;
  joinUrlLink.href = joinUrl;
  joinUrlLink.textContent = joinUrl;
  qrcodeContainer.innerHTML = "";
  new QRCode(qrcodeContainer, { text: joinUrl, width: 200, height: 200 });

  subscribeForHostRoom(currentRoomCode);
  await loadParticipants();
  roomAlreadyCreatedOnce = true;
}

async function infectNow() {
  if (!currentRoomCode) {
    return;
  }
  const participants = await loadParticipants();
  if (!participants.length) {
    loginStatus.textContent = "No participants joined yet.";
    return;
  }

  const infectCount = Number(infectCountInput.value);
  const targetCount = Math.min(Math.max(0, infectCount), participants.length);
  const shuffled = [...participants].sort(() => Math.random() - 0.5);
  const infectedIds = new Set(shuffled.slice(0, targetCount).map((p) => p.student_id));

  for (const row of participants) {
    const { error } = await supabaseClient
      .from("participants")
      .update({ status: infectedIds.has(row.student_id) ? "infected" : "uninfected" })
      .eq("room_code", currentRoomCode)
      .eq("student_id", row.student_id);
    if (error) {
      loginStatus.textContent = `Status update failed: ${error.message}`;
      return;
    }
  }

  const { error: roomError } = await supabaseClient
    .from("rooms")
    .update({ state: "revealed", infect_count: infectCount })
    .eq("code", currentRoomCode);
  if (roomError) {
    loginStatus.textContent = `Room state update failed: ${roomError.message}`;
    return;
  }

  hasAssignedInfection = true;
  revealBtn.disabled = false;
  resultsSection.classList.add("hidden");
  infectedList.innerHTML = "";
  loginStatus.textContent = "Assignment complete. Click Reveal Infected to view names.";
}

async function revealInfected() {
  if (!currentRoomCode || !hasAssignedInfection) {
    return;
  }
  const { data, error } = await supabaseClient
    .from("participants")
    .select("student_id,student_name,status")
    .eq("room_code", currentRoomCode)
    .eq("status", "infected")
    .order("joined_at", { ascending: true });
  if (error) {
    loginStatus.textContent = `Reveal failed: ${error.message}`;
    return;
  }
  renderInfectedList(data || []);
  resultsSection.classList.remove("hidden");
  loginStatus.textContent = "Infected list revealed.";
}

async function resetInfection() {
  if (!currentRoomCode) {
    return;
  }
  const confirmResetInfection = window.confirm(
    "Reset infection will keep everyone in the room but set all participant statuses back to waiting. Continue?"
  );
  if (!confirmResetInfection) {
    return;
  }

  const { error: participantError } = await supabaseClient
    .from("participants")
    .update({ status: "waiting" })
    .eq("room_code", currentRoomCode);
  if (participantError) {
    loginStatus.textContent = `Reset infection failed: ${participantError.message}`;
    return;
  }

  const { error: roomError } = await supabaseClient
    .from("rooms")
    .update({ state: "waiting" })
    .eq("code", currentRoomCode);
  if (roomError) {
    loginStatus.textContent = `Reset infection failed: ${roomError.message}`;
    return;
  }

  hasAssignedInfection = false;
  revealBtn.disabled = true;
  infectedList.innerHTML = "";
  resultsSection.classList.add("hidden");
  loginStatus.textContent = "Infection reset. Participants remain in room.";
}

async function resetRoom() {
  if (!currentRoomCode) {
    return;
  }
  const confirmResetRoom = window.confirm(
    "Reset room will remove all participants, clear infected results, and return everyone to waiting. Continue?"
  );
  if (!confirmResetRoom) {
    return;
  }
  const { error: deleteError } = await supabaseClient
    .from("participants")
    .delete()
    .eq("room_code", currentRoomCode);
  if (deleteError) {
    loginStatus.textContent = `Reset failed: ${deleteError.message}`;
    return;
  }

  const { error: roomError } = await supabaseClient
    .from("rooms")
    .update({ state: "waiting" })
    .eq("code", currentRoomCode);
  if (roomError) {
    loginStatus.textContent = `Reset failed: ${roomError.message}`;
    return;
  }

  joinedCount.textContent = "0";
  participantsList.innerHTML = "";
  infectedList.innerHTML = "";
  hasAssignedInfection = false;
  revealBtn.disabled = true;
  resultsSection.classList.add("hidden");
  loginStatus.textContent = "Room reset.";
}

async function refreshStudentStatus() {
  if (!activeStudentRoomCode || !studentId) {
    return;
  }
  const { data } = await supabaseClient
    .from("participants")
    .select("status")
    .eq("room_code", activeStudentRoomCode)
    .eq("student_id", studentId)
    .maybeSingle();
  if (!data) {
    setStudentState("waiting");
    return;
  }
  setStudentState(data.status || "waiting");
}

function subscribeForStudentRoom() {
  clearStudentSubscriptions();
  studentParticipantChannel = supabaseClient
    .channel(`student-${activeStudentRoomCode}-${studentId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "participants",
        filter: `room_code=eq.${activeStudentRoomCode}`,
      },
      async () => {
        await refreshStudentStatus();
      }
    )
    .subscribe();

  studentRoomChannel = supabaseClient
    .channel(`student-room-${activeStudentRoomCode}`)
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "rooms",
        filter: `code=eq.${activeStudentRoomCode}`,
      },
      (payload) => {
        if (payload.new.state === "waiting") {
          setStudentState("waiting");
        }
      }
    )
    .subscribe();
}

async function studentJoin(event) {
  event.preventDefault();
  const studentName = studentNameInput.value.trim();
  const normalizedCode = normalizeRoomCode(studentRoomCodeInput.value);

  if (!studentName) {
    studentStatus.textContent = "Please enter your name.";
    return;
  }
  if (!validRoomCode(normalizedCode)) {
    studentStatus.textContent = "Room code must be exactly 4 letters or numbers.";
    return;
  }

  studentRoomCodeInput.value = normalizedCode;
  activeStudentRoomCode = normalizedCode;
  studentId = getSessionStudentId(activeStudentRoomCode);
  joinedStudentName = studentName;
  studentJoined = true;
  studentRoomDisplay.textContent = `Room: ${activeStudentRoomCode}`;

  await supabaseClient
    .from("participants")
    .delete()
    .eq("room_code", activeStudentRoomCode)
    .eq("student_id", studentId);

  const { error } = await supabaseClient.from("participants").insert({
    room_code: activeStudentRoomCode,
    student_id: studentId,
    student_name: studentName,
    status: "waiting",
  });
  if (error) {
    studentJoined = false;
    joinedStudentName = "";
    studentStatus.textContent = `Could not join room: ${error.message}`;
    updateStudentJoinUI();
    return;
  }

  studentStatus.textContent = "Joined. Waiting for host...";
  updateStudentJoinUI();
  setStudentState("waiting");
  subscribeForStudentRoom();
  await refreshStudentStatus();
}

async function leaveRoom() {
  if (!studentJoined) {
    return;
  }

  if (activeStudentRoomCode && studentId) {
    await supabaseClient
      .from("participants")
      .delete()
      .eq("room_code", activeStudentRoomCode)
      .eq("student_id", studentId);
  }

  clearStudentSubscriptions();
  studentJoined = false;
  joinedStudentName = "";
  currentStudentState = "none";
  activeStudentRoomCode = "";
  studentId = "";
  studentStatus.textContent = "You left the room. You can join a new room now.";
  waitingState.classList.add("hidden");
  infectedState.classList.add("hidden");
  safeState.classList.add("hidden");
  updateStudentJoinUI();
}

showLoginBtn.addEventListener("click", () => {
  loginForm.classList.toggle("hidden");
});

loginForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (hostPasswordInput.value === HOST_PASSWORD) {
    hostAuthed = true;
    loginStatus.textContent = "Logged in as host.";
  } else {
    hostAuthed = false;
    loginStatus.textContent = "Invalid password.";
  }
  setAuthedUI();
});

studentJoinForm.addEventListener("submit", studentJoin);
leaveRoomBtn.addEventListener("click", leaveRoom);
createRoomBtn.addEventListener("click", createRoom);
infectBtn.addEventListener("click", infectNow);
revealBtn.addEventListener("click", revealInfected);
resetInfectionBtn.addEventListener("click", resetInfection);
resetBtn.addEventListener("click", resetRoom);

const prefilledRoom = normalizeRoomCode(new URLSearchParams(window.location.search).get("room"));
if (prefilledRoom) {
  studentRoomCodeInput.value = prefilledRoom;
}
roomCodeInput.value = randomRoomCode();
updateStudentJoinUI();
setAuthedUI();
