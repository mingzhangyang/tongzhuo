import { isValidRoomId } from '../shared/roomId';
import { renderHome } from './home';
import { renderRoom } from './room';
import './styles.css';

const app = document.getElementById('app')!;
const roomId = location.pathname.match(/^\/r\/([^/]+)\/?$/)?.[1];

if (roomId && isValidRoomId(roomId)) {
  renderRoom(app, roomId.toUpperCase());
} else {
  renderHome(app);
}
