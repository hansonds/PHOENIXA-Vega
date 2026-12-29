/**
 * The text box the highlight is on, for typing with the phone (Android PHOENIXA 2.7.x): the TV says which box is
 * chosen (its name, whether it's a password and whether it's open), never what's in it.
 */
export interface RemoteField { label: string; password: boolean; editing: boolean; set: (text: string) => void; done: () => void }

let field: RemoteField | null = null;
let told: (() => void) | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

const tell = (ms: number) => {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => told?.(), ms);
};

export function remoteFieldChosen(f: RemoteField) {
  field = f;
  tell(150);
}
export function remoteFieldLeft(f: RemoteField) {
  if (field !== f) return;
  field = null;
  tell(250);
}
export const remoteField = () => field;
/** The TV remote tells the server again when the chosen box changes */
export function onRemoteFieldChange(f: () => void) {
  told = f;
}
