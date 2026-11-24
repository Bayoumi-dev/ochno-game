import { Room, ServerError, type Client } from 'colyseus';
import { JoinOptions, MAX_PLAYERS, PROTOCOL_VERSION } from '@ochno/protocol';

/** Seconds a dropped player's seat is held before they're removed. */
export const RECONNECT_SECONDS = 60;

export type Seat = { sessionId: string; displayName: string; connected: boolean };

/**
 * One Ochno match. M0 skeleton: validates joins, tracks seats, holds a seat on disconnect.
 * Game state is sent as per-player messages (never schema-synced) so hands stay private.
 */
export class OchnoRoom extends Room {
  override maxClients = MAX_PLAYERS;

  readonly seats = new Map<string, Seat>();

  override onAuth(_client: Client, options: unknown) {
    const parsed = JoinOptions.safeParse(options);
    if (!parsed.success) {
      throw new ServerError(400, 'Invalid join options');
    }
    if (parsed.data.protocolVersion !== PROTOCOL_VERSION) {
      throw new ServerError(426, 'Please update Ochno to play online');
    }
    return parsed.data;
  }

  override onJoin(client: Client, _options: unknown, auth: JoinOptions) {
    this.seats.set(client.sessionId, {
      sessionId: client.sessionId,
      displayName: auth.displayName,
      connected: true,
    });
    this.broadcastSeats();
  }

  override async onDrop(client: Client) {
    const seat = this.seats.get(client.sessionId);
    if (seat) seat.connected = false;
    this.broadcastSeats();
    await this.allowReconnection(client, RECONNECT_SECONDS);
  }

  override onReconnect(client: Client) {
    const seat = this.seats.get(client.sessionId);
    if (seat) seat.connected = true;
    this.broadcastSeats();
  }

  override onLeave(client: Client) {
    this.seats.delete(client.sessionId);
    this.broadcastSeats();
  }

  private broadcastSeats() {
    this.broadcast('seats', [...this.seats.values()]);
  }
}
