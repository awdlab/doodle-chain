export class UserInfo {
  public id!: string;
  /** From the account (core). Missing in local dev mode. */
  public email?: string;
  /** An awdlab admin (the access token's admin claim): may open the admin area. */
  public admin?: boolean;
}
