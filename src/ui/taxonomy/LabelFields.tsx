import { useTranslation } from "react-i18next";

import type { Bilingual } from "../../domain/txnRead.ts";
import { TextField } from "../kit/Inputs.tsx";

const PT = "label-pt";
const EN = "label-en";
/** The limit of the engine. */
const LONGEST = 80;

/** A name in both languages. Only the Portuguese one is needed. */
export function LabelFields({ label, need, onChange }: {
  readonly label: Bilingual;
  readonly need: (empty: boolean) => string | null;
  readonly onChange: (label: Bilingual) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <TextField label={t("tax.pt")} testId={PT} maxLength={LONGEST} value={label.pt} error={need(label.pt.trim() === "")} onText={(pt) => { onChange({ ...label, pt }); }} />
      <TextField label={t("tax.en")} help={t("tax.en_help")} testId={EN} maxLength={LONGEST} value={label.en} onText={(en) => { onChange({ ...label, en }); }} />
    </>
  );
}
