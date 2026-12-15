import session from 'express-session';
import { query } from '../config/database.js';
import { SESSION_IDLE_TIMEOUT_MS } from '../config/session.js';
export class MySQLSessionStore extends session.Store {
  get(sid,callback) {
    query('SELECT data FROM sessions WHERE sid=? AND expires_at>?',[sid,Date.now()]).then(rows=>callback(null,rows[0]?JSON.parse(rows[0].data):null)).catch(callback);
  }
  set(sid,data,callback=()=>{}) {
    const expiry=data.cookie?.expires?new Date(data.cookie.expires).getTime():Date.now()+SESSION_IDLE_TIMEOUT_MS;
    query('INSERT INTO sessions(sid,data,expires_at) VALUES (?,?,?) ON DUPLICATE KEY UPDATE data=VALUES(data),expires_at=VALUES(expires_at)',[sid,JSON.stringify(data),expiry]).then(()=>callback()).catch(callback);
  }
  destroy(sid,callback=()=>{}) { query('DELETE FROM sessions WHERE sid=?',[sid]).then(()=>callback()).catch(callback); }
  touch(sid,data,callback=()=>{}) {this.set(sid,data,callback);}
}
