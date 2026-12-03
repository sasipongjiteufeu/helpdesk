import { Store, SessionData } from 'express-session';
import { createPool, Pool, RowDataPacket } from 'mysql2/promise';

/** Shared, expiring sessions; independent of TypeORM schema synchronization. */
export class MysqlSessionStore extends Store {
  // Small dedicated MySQL connection pool (separate from TypeORM's).
  private readonly pool: Pool;
  // Timer that periodically deletes expired sessions; cleared in close().
  private cleanup?: NodeJS.Timeout;

  /** Opens the connection pool using the DATABASE_* environment variables (max 3 connections). */
  constructor() {
    super();
    this.pool = createPool({
      host: process.env.DATABASE_HOST,
      port: Number(process.env.DATABASE_PORT || 3306),
      user: process.env.DATABASE_USER,
      password: process.env.DATABASE_PASSWORD,
      database: process.env.DATABASE_NAME,
      connectionLimit: 3,
    });
  }

  /**
   * Creates the helpdesk_sessions table if missing (sid = session id, data = JSON
   * session, expires = expiry in epoch milliseconds) and starts a 15-minute timer
   * that removes expired rows. The timer is unref'd so it never keeps the process alive.
   */
  async initialize() {
    await this.pool.execute(`CREATE TABLE IF NOT EXISTS helpdesk_sessions (
      sid VARCHAR(128) NOT NULL PRIMARY KEY,
      data MEDIUMTEXT NOT NULL,
      expires BIGINT NOT NULL,
      INDEX idx_session_expiry (expires)
    )`);
    this.cleanup = setInterval(() => {
      void this.pool.execute('DELETE FROM helpdesk_sessions WHERE expires <= ?', [Date.now()])
        .catch(() => this.emit('disconnect'));
    }, 15 * 60 * 1000);
    this.cleanup.unref();
  }

  /** Loads a session by id. Returns null when it does not exist or has expired. */
  get(sid: string, callback: (err: any, session?: SessionData | null) => void) {
    this.pool.execute<RowDataPacket[]>(
      'SELECT data FROM helpdesk_sessions WHERE sid = ? AND expires > ?', [sid, Date.now()],
    ).then(([rows]) => {
      let session: SessionData | null = null;
      try { session = rows.length ? JSON.parse(rows[0].data) : null; }
      catch (error) { callback(error); return; }
      callback(null, session);
    }, callback);
  }

  /** Inserts or updates a session. Expiry comes from the cookie, defaulting to 8 hours from now. */
  set(sid: string, session: SessionData, callback: (err?: any) => void = () => {}) {
    // Expiry time in epoch milliseconds.
    const expires = session.cookie.expires
      ? new Date(session.cookie.expires).getTime() : Date.now() + 8 * 60 * 60 * 1000;
    this.pool.execute(
      'INSERT INTO helpdesk_sessions (sid, data, expires) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE data = VALUES(data), expires = VALUES(expires)',
      [sid, JSON.stringify(session), expires],
    ).then(() => callback(), callback);
  }

  /** Deletes a session (used on logout). */
  destroy(sid: string, callback: (err?: any) => void = () => {}) {
    this.pool.execute('DELETE FROM helpdesk_sessions WHERE sid = ?', [sid])
      .then(() => callback(), callback);
  }

  /** Stops the cleanup timer and closes the connection pool (called on shutdown). */
  async close() {
    if (this.cleanup) clearInterval(this.cleanup);
    await this.pool.end();
  }
}
