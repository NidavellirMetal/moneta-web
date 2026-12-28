import type { AccountActions, HouseholdSetup } from "../../api/accounts.ts";

/** What each part of the page gets. */
export interface SetupProps {
  readonly page: HouseholdSetup;
  readonly actions: AccountActions;
  readonly now: Date;
  /** Read the accounts, the members, and the scopes again. */
  readonly onChanged: () => void;
}
