import { useEffect, useId, useRef, useState, type DragEvent } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "./Button.tsx";
import { Icon } from "./Icon.tsx";

/**
 * A place for one file. The native input does the work, so the keyboard and a
 * phone can use it, and a drop is an extra. The page decides what it accepts.
 */
export function FileDrop({ prompt, help, chosen, accept, error, testId, onFiles, onRemove }: {
  /** What the place takes, such as "Largue aqui um PDF". */
  readonly prompt: string;
  readonly help: string;
  /** The name and the size of the file that is there. */
  readonly chosen: { readonly name: string; readonly size: string } | null;
  readonly accept: string;
  readonly error: string | null;
  readonly testId: string;
  readonly onFiles: (files: readonly File[]) => void;
  readonly onRemove: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  useNoStrayDrop();
  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    onFiles([...event.dataTransfer.files]);
  };
  return (
    <div
      className={over ? "drop drop-over" : "drop"}
      data-testid={`${testId}-drop`}
      onDragOver={() => { setOver(true); }}
      onDragLeave={(event) => { setOver(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)); }}
      onDrop={drop}
    >
      <p>{prompt}</p>
      <span className="drop-pick">
        <label htmlFor={id} className="btn">{t(chosen === null ? "kit.drop.choose" : "kit.drop.other")}</label>
        <input
          ref={input}
          id={id}
          type="file"
          accept={accept}
          data-testid={testId}
          aria-invalid={error !== null}
          aria-describedby={`${id}-help ${id}-error`}
          onChange={(event) => {
            const files = [...event.currentTarget.files ?? []];
            /* The same file can be chosen again after it was refused. */
            event.currentTarget.value = "";
            if (files.length > 0) {
              onFiles(files);
            }
          }}
        />
      </span>
      <p id={`${id}-help`} className="field-help">{help}</p>
      <div role="alert" id={`${id}-error`}>
        {error === null ? null : <p className="field-error"><Icon name="error" />{error}</p>}
      </div>
      <div className="drop-file">
        <p role="status" data-testid={`${testId}-chosen`}>{chosen === null ? null : <><strong>{chosen.name}</strong> · {chosen.size}</>}</p>
        {chosen === null ? null : (
          <Button
            variant="quiet"
            testId={`${testId}-remove`}
            aria-label={t("kit.drop.remove", { name: chosen.name })}
            onClick={() => {
              input.current?.focus();
              onRemove();
            }}
          >
            <Icon name="remove" />
          </Button>
        )}
      </div>
    </div>
  );
}

/** A file that lands beside the place would open in the browser and close the page. */
function useNoStrayDrop(): void {
  useEffect(() => {
    const stop = (event: Event) => { event.preventDefault(); };
    window.addEventListener("dragover", stop);
    window.addEventListener("drop", stop);
    return () => {
      window.removeEventListener("dragover", stop);
      window.removeEventListener("drop", stop);
    };
  }, []);
}
