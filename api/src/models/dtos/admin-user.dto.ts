export class AdminUserDto {
  /** The account user id. Missing for an old paint login, which is known only by its email. */
  public userId?: string;
  public email?: string;
  /** Lobbies this user created. */
  public lobbies!: number;
}
