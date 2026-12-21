/** A pending "connect old paint login" request, confirmed through a link mailed to the old email. */
export interface LegacyLink {
  token: string;
  /** The account that asked; only it can confirm. */
  userId: string;
  email: string;
  /** UTC epoch ms. */
  expires: number;
}
