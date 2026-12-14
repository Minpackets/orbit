export function startRound(room, host) {
  for (const socket of room.state.players.keys()) room.input(socket, { type: 'ready', ready: true });
  room.input(host, { type: 'start' });
}
