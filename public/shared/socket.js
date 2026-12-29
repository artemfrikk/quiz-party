import { io } from '/socket.io/socket.io.esm.min.js';

export function connect() {
  return io({ transports: ['websocket', 'polling'] });
}

export function emit(socket, event, data) {
  if (!socket.connected) return Promise.resolve(null);
  return new Promise((resolve) => {
    socket.timeout(8000).emit(event, data, (err, response) => resolve(err ? null : response));
  });
}
