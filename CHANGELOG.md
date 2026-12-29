# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.4.0] - 2026-12-29

This version needs engine 0.5.0.

### Added

- A member can have the mark **Pays the joint bills**. The settlement needs it to know who owes whom. Without it, the pages say where to set it and show no figure.

### Changed

- Dependabot leaves out TypeScript 6.1 and later until 2027-01-28, because `typescript-eslint` cannot use it yet. After that day `scripts/check-review-dates.sh` fails in every pull request and in the weekly run, until the hold is removed or renewed.

## [0.3.0] - 2026-12-28

This version needs engine 0.4.0.

### Added

- When an import cannot be reverted because someone changed its transactions, the dialog lists them, each with a link.

### Changed

- **The license is proprietary.** Releases up to 0.2.1 stay under the MIT License.
- The repository and the image belong to Nidavellir Metal: `ghcr.io/nidavellirmetal/moneta-web`. The images up to 0.2.1 stay at the old address.
- The report by beneficiary is one request to the engine. The client added up one series for each member.
- The client is built and tested with Node 26. i18next, react-i18next, Vite, and knip are newer.

## [0.2.1] - 2026-12-28

### Changed

- An amount with a minus is red. The minus stays, so the meaning does not depend on the colour. Totals that have no sign keep the colour of the text.

### Security

- StrykerJS takes patched versions of `minimatch` and `qs`. Both are for development only.

## [0.2.0] - 2026-12-28

### Added

- The image answers its health check with `/usr/bin/moneta-healthcheck`, a static program that asks only `http://127.0.0.1:8080/`.
- Hashed assets are cached as immutable, the entry page is revalidated, and scripts and styles are compressed.
- Every answer carries `Permissions-Policy` and `Cross-Origin-Opener-Policy`.
- A failed load shows a localized message and a Retry button. A render failure shows a recovery view.
- Each route sets the document title, and a navigation moves the focus to the page heading.
- One visual language for every page: colours, sizes, and distances in one file, and styled headings, forms, tables, and buttons in light and dark.
- The dashboard shows the figures of the month in cards, says how many lines wait, and has the month and the year to choose. On a phone it starts with what was spent and the six largest categories.
- The transfer of the dashboard says until when it counts, and that it is provisional while lines wait. The cash says how much has no explanation.
- An open import on the dashboard leads to its lines, and another one to the history.
- The search for a page opens as a window over the page. The arrows choose, Enter opens, and Esc closes.
- The summary before several lines are registered is a window that names each line, marks the ones with the default scope, and shows a refusal in place.
- The charts of the dashboard and the trends show amounts, an axis, and a tooltip, work with the arrow keys, and switch to a table with the same numbers.
- Money in shows a plus sign, and each amount field explains an amount it cannot read.
- The client accepts the `moneta_csrf` cookie of an engine that runs without TLS.
- The navigation groups the pages under four headings, marks the open page, and lists Card statements. On a phone and a narrow window it is a bar with the daily pages and a menu with every page.
- Review shows in the navigation how many lines wait. The number follows each decision.
- One menu holds the language, the theme, the settings, and the way out. The theme can follow the system again.
- The first Tab stop of a page skips to its content.
- The sign-in form works with a password manager, names an empty field, and says that it is signing in.
- An address with no page says so and links to the dashboard.
- The security policy asks for a private report through GitHub.
- `busy`, `parser_unavailable`, and `internal_error` have their own messages, and a `Retry-After` says how long to wait. A busy upload offers Retry after that time and never sends the file again by itself.
- A confirm of a grouped line names the other members of the group.
- A revert says how many links to other lines it removed and how many lines of other imports went back to Review.
- Review has three lists: high confidence, to decide, and put aside. Each tab says how many lines are loaded.
- High confidence is a table grouped by label or by date. "Select this list" ticks up to 200 complete lines and never cuts a group. A possible duplicate, a default scope, or an unsaved edit has no box and a "Decide" button.
- A line put aside can be restored, at once or from its list.
- A fee takes the labels and the split chosen for its purchase, and the card shows them before the confirm.
- The card offers the three best guesses of the model with the keys 1, 2, and 3. A key picks a guess and does not confirm.
- The card names the account, picks a subcategory, and says in one sentence why a line was proposed, with a link to the rule. It also says when lines of a merchant are often split.
- Review says when proposals are being worked out, also after a rule was saved there, and reads the lines again when they are ready. With an edit on the screen it waits for a button.
- On a phone the confirm button of the card stays in sight, beside Previous and Next, and "More" holds the other actions. A new card never leaves a control half under that bar.
- The settings can turn off the keys of one character in Review.
- The rule of a suggestion is saved with its id, which accepts the suggestion. Leaving the editor keeps it open.
- The review card asks whose line it is with one button for each scope, has a split editor, shows a possible duplicate beside the registered line, and can restore the proposal.
- The card has keys for every decision, listed behind "?". Enter does nothing for a quarter of a second after a new card.
- A confirmation says what was registered and links to the line. The lines decided in this visit are listed beside the card.
- Before the summary of a selection, Review reads the lines again and unticks the ones that changed or left. The summary counts the fees and the split lines.
- A proposal that changed shows the old and the new labels, and a choice of the person stays on the screen.
- After two equal corrections of one merchant, Review offers a rule, to save there or to open in the editor.
- Transactions shows the bank text, the scope, the category, and the number of parts of each line, the newest first, and says how many lines the filters match and their sum. On a phone the lines are grouped by day.
- Transactions filters by period, scope, category, subcategory, account, tag, type, amount, origin of the labels, split, links, and who confirmed. The filters are in the address, and the search text is not.
- A line opens beside the list on a wide page, with its parts, the reason for its category, its links to other lines, its note, its origin, and its history with names. Links can be added and removed.
- The split editor changes the subcategory, the person, the tags, and the note of each part, and can start from a split template.
- Split templates have their own page: write one, try it with an amount, and remove it.
- The scope and the category of a line change from the list. Ticked lines take one scope, category, or set of tags together, or are cut by one split template. A scope change says what moves first.
- The filters of Transactions can be saved as a view with a name.
- An equal cash line asks whether to register it again.
- Import takes a file by drag and drop or with a button, says that it is sending and then that the file is being read, and keeps the choices after a refusal.
- An import shows its days, how many lines each level of confidence has, and whether the balance agrees with the statement, with the rows that do not.
- The columns of a CSV are proposed from the file, with a preview of the first ten lines as they will be read, and are saved as a profile that is sent with the file. The preview stays in the browser.
- The amount in another currency can be one of the columns, so that the fees of such a purchase follow it. A profile that reads nothing of a file is not changed: the file gets a new one.
- The profiles have a tab of their own, to change or delete them.
- The import history shows the account and the state of each file, continues an open one, and says what a revert deletes. Lines that were changed after they were registered need a second yes.
- A file that was imported before leads to the earlier import.
- Joint says who should transfer how much to whom, and until which day it counts. It splits the amount into what the transactions show and what was agreed outside them, and adds or removes such an adjustment.
- Joint and Personal have a chart by category and one table with every figure of a period, such as the contribution, the share, and the difference. A year also has its rates, and the yearly table compares five years. On a phone a period opens on a tap.
- A period of Joint and Personal opens its transactions.
- Cash starts with the form of a new expense. It names each empty field, takes the only cash account by itself, and is ready for the next expense after a save. The page shows one month or one year, and says for each month how much has no explanation.
- Cashback has a chart of the received and the estimated amount, says for each statement how it differs from the rate, and offers the programmes of the household by name.
- Reports has four tabs. The annual history has a chart by category and a table, and each year opens its transactions. A trend is chosen by name and can lay three years on top of each other. Tags and beneficiaries list what was spent on each in a year.
- Card statements lists the statements of a year for each card and says what is still open: the debit, its amount, lines that wait, or lines that are missing. A statement shows what it prints, the bank debit, and its lines.
- The bank debit of a statement can be chosen, changed, and removed.
- Rules says in one sentence when each rule applies and what it does, with the uses of 30 days and in total. The search, the group, the state, the origin, and the problem are in the address. On a phone each rule is a block.
- Each rule has a menu to edit, duplicate, apply to transactions, move, and archive, and a switch. Alt with the up or down arrow moves a rule, and the focus stays on it.
- An archived rule can be found by its state and put back.
- The parts of Rules are tabs. The new part Runs lists the times the rules were applied to registered lines.
- The diagnostics say what to do about each problem, name the rule that decides first, and follow "Run now" until the check ends.
- A rule can be applied to a period from its menu. The page of the run shows each change with names, and asks for the count when lines labelled by hand are part of it.
- The editor shows the rule as a sentence while it is written, says what is missing, writes amounts in euros, and tries the rule on the registered lines or on an invented one.
- The history of a rule says who changed what, with each version as a sentence.
- A merchant pattern can be changed and removed. The form explains a value it cannot take.
- An import of rules names each rule, template, and pattern, and what happens to it, before it is applied.
- Accounts and members is a new page. It adds and closes accounts, says which one has no default scope and refuses imports, keeps the members, and sets what each adult pays of the joint scope and from which day.
- Categories shows each category with its subcategories and its chart colour, and edits one at a time in a form that makes the code from the name. A merge says how many transactions move, and an archive names the rules it turns off.
- "See transactions" of an import opens exactly the lines it registered. The filter can be taken away like the others.
- The columns of a CSV can say that a comma groups the thousands, as in `1,234.50`.
- The old names of the workbook are mapped by choosing a subcategory and tags by name.
- Settings changes the password, keeps the reference incomes with an undo, and shows how often the classifier is right. It can learn again from there.

### Fixed

- Cashback opens the first programme of the household. It asked for one fixed programme, and a household without it read an error.
- Cash no longer fills in the scope of the last expense, which registered a personal expense as joint without a question.
- A change of the period on Cash keeps the expense that is half typed.
- A page that is opened or reloaded with a session uses the language saved for the person, and not the one of the browser.
- Signing in and changing the language keep the title of the page.
- The checkboxes and pickers of the rules pages have a name.
- A category keeps its colour in every month of the dashboard.
- The table of a chart scrolls on a phone instead of losing its last column.
- The last step to the current month keeps the focus on its button.
- A trend says that spending is positive, and its table no longer marks spending as money in.
- A category bar of the dashboard opens the lines of the same month, and the list says which category and month it shows.
- A refused request says "Try again" once, not twice, when the server also names a time.
- Ctrl, Cmd, Shift, or the middle button on a link of the navigation opens a tab.
- The fields of a split, the pickers of Review, and the last column of the transactions have a name.
- A date in a table no longer breaks over two lines.
- A page that is still loading shows grey shapes in the size of the content, and a fast answer shows none.
- A second click on the confirm button of the summary no longer sends the same lines twice.
- A closed window gives the focus back to the button that opened it.
- An amount typed in Portuguese as `1.234,50` is read. It was refused in every form.
- A dark system no longer flashes a light page at the start.
- The average of a category is a line over its bar, so it also shows when it is lower than the month.
- No page scrolls sideways at 320 pixels.
- Enter on a button or a picker of the review card no longer confirms the line, and a held key does nothing.
- A scope or category changed on Review is saved before the confirm, also in table mode. When a save fails, nothing is registered.
- A split is not saved while the percents on the screen differ from its amounts.
- Applying the legacy map first saves the mapping still being edited.
- A refused request shows its own message instead of "unknown", and a changed proposal reloads.
- A lost network no longer leaves a page on "loading", and a failed action keeps what was typed.
- Back and Forward change the page.
- A missing asset answers `404` instead of the entry page.
- An expired session shows the sign-in form and returns to the same page.
- The CSV export downloads the file instead of failing to read it as JSON.
- The translation check reads each source file once, without checking the path first.
- The statement upload goes through the client, so an expired session applies to it too.
- A changed proposal updates the row the engine names, not the clicked one. An incomplete group reads the queue again.
- Group members that are already decided stay out of the review queue.
- Changing the name-conflict choice on `/rules/exchange` previews the chosen file again.
- The form for a new preview, after a stale one, lists the accounts.
- Saving a rule in the editor keeps its subcategory and its person. Both were lost.
- A change in a nested condition no longer reaches another condition, and the last condition of an inner group can be removed.
- A rule whose conditions the editor cannot show keeps them, and its name, group, and action can still be changed.
- The test of a stored rule no longer reports that the rule itself decides first.
- A postponed suggestion is no longer listed as open.
- A run that failed says so, and can be applied again or undone. The page of a run stops asking the server when the run ends.
- A run shows a change of subcategory, tag, or person, and says why a list that is not complete cannot be applied.
- A new preview of one rule stays with that rule. It ran all the rules.
- The import of rules cannot be applied twice.
- The history explains why an old version cannot come back when another rule has its name or its place.
- A preview without a change says that there is nothing to apply.
- The open tab of a page can be read in high contrast mode. Its text had the colour of its background.
- The count on a tab is read as a number. A screen reader said that the lines were waiting to be confirmed.
- A session that ends while a window is open shows a sign-in form that works. The window comes back with what was typed. Ctrl+K and `?` do nothing until then.
- Every line put aside in Review can be reached. The list stopped after the first 200.
- A split in Review is not applied while one of its amounts cannot be read. It kept the amount from before.
- Restoring a group in Review moves the lines that were restored, and a second try asks only for the rest.
- After the last line of Review, the offer of a rule, the lines decided in this visit, and an Undo that failed stay on the page.
- A space typed in a search field stays. "pingo doce" became "pingodoce" when the typing paused.
- Two changes of the reference incomes in a row keep both. The second one brought back what the first had removed.
- An older answer no longer replaces what was just saved.
- Text typed while a save runs is kept, in the rule editor, the note of a line, the cash form, the saved views, the groups of rules, and the shares.
- Joint, Card statements, and the test of a split template no longer show figures of one choice under the name of another while the next one loads.
- The order of the rules can be changed only when the whole list is loaded, also right after a filter is removed.
- Every tag is read, not only the first 200. A split of many lines leaves out a line with a tag that is not known, and names it.
- The choice of the bank debit of a statement asks for the bank accounts only, finds the exact amount first, and can load more lines. The links of a line load more lines too.
- The CSV export is saved exactly as the server sends it. A byte order mark at its start was lost, and Excel needs it.

### Changed

- `/taxonomy` is `/categories`, `/settings` is `/settings/profile`, the CSV export is `/settings/inputs`, `/reports` is `/reports/annual`, and `/reports/cards` is `/statements`. The old addresses redirect.
- `/members` opens the first adult, with the other adults listed above the report.
- The search text and the trend series key stay out of the address. A reload and Back keep them, and a copied link opens without them.
- **Breaking for deployments:** `/usr/bin/wget` is gone. A health check that calls it has to call `/usr/bin/moneta-healthcheck` with no argument.
- The image runs as `101:102`, and its entrypoint is `nginx -e stderr`.
- The image uses the current `node:24-alpine` base.
- ESLint 10. The `legacy-peer-deps` setting is gone.
- A weekly run changes the money code in small ways and checks that the tests notice.
- CI uses guardrails and github-scaffold `1.23.0`, nodedevops `1.11.0`, containerdevops `6.27.0`, and commondevops `v6.33.0`.
- **Breaking:** the client needs engine `0.3.0` or later, and is tested with `0.3.1`. The OpenAPI document is pinned to `v0.3.1`.
- A label that a person picks in Review is saved as manual, so a later run of the rules leaves it alone.
- A line with a subcategory can be edited. Saving its parts keeps the subcategory and the person.
- The engine contract is pinned in `vendor/moneta/contract.lock.json`.

### Security

- The image ships no BusyBox, so it has no shell under any name.
- The image keeps its package list, so Trivy, Syft, and Grype see nginx, OpenSSL, pcre2, zlib, and musl. CI fails when the list is empty.
- The access log no longer stores the query string or the `Referer`.

## [0.1.0] - 2026-12-12

### Added

- Static client served by nginx. A `v*` tag publishes the image. The page does not register a line.

### Fixed

- The scratch image copies the musl loader for the platform being built.
- OpenAPI document pinned to engine release `v0.1.0`.
