// Connect the browser to the Socket.IO server.
const socket = io();

// Get the elements from chat.ejs so JavaScript can update them.
const connectionStatus = document.getElementById('connectionStatus');
const roomSelect = document.getElementById('roomSelect');
const joinRoomButton = document.getElementById('joinRoomButton');
const currentRoomDisplay = document.getElementById('currentRoom');
const userList = document.getElementById('userList');
const messages = document.getElementById('messages');
const messageForm = document.getElementById('messageForm');
const messageInput = document.getElementById('messageInput');
const sendButton = document.getElementById('sendButton');
const chatError = document.getElementById('chatError');

let currentRoom = null;
let joiningRoom = false;

function updateMessageForm() {
    const canSend = socket.connected && currentRoom && !joiningRoom;
    messageInput.disabled = !canSend;
    sendButton.disabled = !canSend;
}

// Update the connection status when Socket.IO connects.
socket.on('connect', () => {
    connectionStatus.textContent = 'Connected';
    const selectedRoom = roomSelect.value;
    if (selectedRoom) {
        socket.emit('joinRoom', selectedRoom);
    }

    updateMessageForm();
});


// Update the connection status when Socket.IO disconnects.
socket.on('disconnect', () => {
    connectionStatus.textContent = 'Disconnected';
    currentRoom = null;
    currentRoomDisplay.textContent = 'Not joined';
    userList.replaceChildren();
    updateMessageForm();
});


// Listen for the room-selection button.
joinRoomButton.addEventListener('click', () => {
    const selectedRoom = roomSelect.value;
    if (!socket.connected) {
        chatError.textContent = 'You are not connected to the chat server.';
        return;
    }

    if (!['general', 'games', 'help'].includes(selectedRoom)) {
        chatError.textContent = 'Please select a valid room.';
        return;
    }

    joiningRoom = true;
    chatError.textContent = '';
    updateMessageForm();
    socket.emit('joinRoom', selectedRoom);
});


// The server confirms when the browser successfully joins a room.
socket.on('roomJoined', (roomData) => {
    const roomName = typeof roomData === 'string'
        ? roomData
        : roomData.roomName || roomData.room;

    const previousRoom = currentRoom;
    currentRoom = roomName;
    currentRoomDisplay.textContent = roomName;

    if (previousRoom !== roomName) {
        messages.replaceChildren();
    }

    joiningRoom = false;
    chatError.textContent = '';
    updateMessageForm();
});


socket.on('newMessage', (messageData) => {
    const messageElement = document.createElement('div');
    const usernameElement = document.createElement('strong');
    const textElement = document.createElement('span');
    usernameElement.textContent = messageData.username + ': ';
    textElement.textContent = messageData.message;

    messageElement.append(usernameElement, textElement);
    messages.appendChild(messageElement);

    messages.scrollTop = messages.scrollHeight;
});


socket.on('roomUserList', (users) => {
    if (!Array.isArray(users)) {
        users = users.users || [];
    }
    userList.replaceChildren();
    users.forEach((username) => {
        const userElement = document.createElement('li');
        userElement.textContent = username;
        userList.appendChild(userElement);
    });
});

socket.on('chatError', (error) => {
    chatError.textContent = typeof error === 'string'
        ? error
        : error.message || 'Something went wrong.';
    joiningRoom = false;
    updateMessageForm();
});


messageForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const message = messageInput.value.trim();
    if (!socket.connected) {
        return;
    }

    if (!currentRoom || joiningRoom) {
        return;
    }

    if (message === '') {
        return;
    }

    socket.emit('chatMessage', message);

    messageInput.value = '';
    messageInput.focus();
});

updateMessageForm();