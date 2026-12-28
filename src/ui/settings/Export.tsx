import { useState } from "react";
import { useTranslation } from "react-i18next";

import { preventThen } from "../../app/actions.ts";
import type { SettingsActions } from "../../api/settings.ts";
import { isoDate } from "../../domain/extra.ts";
import type { ExportQuery } from "../../domain/settings.ts";
import { Button } from "../kit/Button.tsx";
import { Card } from "../kit/Card.tsx";
import { SelectField, TextField } from "../kit/Inputs.tsx";
import { useToast } from "../kit/Toast.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useAction } from "../remote.ts";
import { Alert } from "../Remote.tsx";

const CARD = "export";
const FROM = "export-from";
const TO = "export-to";
const FORMAT = "export-format";
const DOWNLOAD = "export-download";
const FAILED = "export-error";

/** The registered lines of some days in a file. */
export function Export({ actions, now }: { readonly actions: SettingsActions; readonly now: Date }) {
  const { t } = useTranslation();
  const lang = useLocale();
  const toast = useToast();
  const exporting = useAction();
  const today = isoDate(now);
  const [from, setFrom] = useState(`${today.slice(0, 4)}-01-01`);
  const [to, setTo] = useState(today);
  const [dialect, setDialect] = useState<ExportQuery["dialect"]>("excel-pt");
  const fault = from === "" || to === "" || from > to;
  const save = () => {
    exporting.run(() => actions.exportCsv({ from, to, lang, dialect }), ({ text }) => {
      download(text, `moneta-${from}-${to}.csv`);
      toast({ text: t("set.exported") });
    });
  };
  return (
    <Card title={t("set.export")} testId={CARD}>
      <p className="muted">{t("set.export_text")}</p>
      <form noValidate onSubmit={preventThen(save)}>
        <div className="filter-fields">
          <TextField label={t("set.from")} testId={FROM} type="date" value={from} onText={setFrom} />
          <TextField label={t("set.to")} testId={TO} type="date" value={to} onText={setTo} />
          <SelectField label={t("set.dialect")} testId={FORMAT} value={dialect} options={[{ id: "excel-pt", name: t("set.excel") }, { id: "rfc4180", name: t("set.rfc") }]} onPick={setDialect} />
        </div>
        <div className="actions"><Button type="submit" testId={DOWNLOAD} busy={exporting.busy} blocked={fault ? t("set.export_days") : null}>{t("set.download")}</Button></div>
        <Alert testId={FAILED} failure={exporting.failure} />
      </form>
    </Card>
  );
}

/** Give the text to the browser as a file. */
function download(text: string, name: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
