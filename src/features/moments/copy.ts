import { useLocale } from "@/i18n";

const pt = {
  open: "Abrir na app", title: "Momentos", part: "Parte", save: "Guardar esta parte", saved: "Guardado em Momentos",
  failed: "Não foi possível guardar a alteração.", instant: "Só este instante", now: "Marcar agora",
  manual: "Ajustar intervalo", start: "Início", end: "Fim", play: "Ouvir daqui", loop: "Repetir",
  resume: "Continuar a música", close: "Voltar à capa", empty: "Toca em Momentos no leitor para guardar uma passagem.",
  device: "Guardados neste dispositivo", remove: "Apagar", confirm: "Confirmar", cancel: "Cancelar",
  share: "Partilhar", copied: "Link copiado", shared: "Ouve a partir de", sharedHint: "Só podes ouvir músicas que já tenhas na biblioteca.",
  missing: "Não encontrei esta gravação na tua biblioteca.", unavailable: "Não foi possível abrir esta música.",
  invalid: "Este link de Momentos é inválido.", shorter: "Esta versão termina antes da passagem.",
  changed: "A gravação ou os tempos podem ser diferentes. Queres ouvir esta versão?",
  local: "Para repetir, ouve neste dispositivo fora da Jam e do DJ.", retry: "Tentar outra vez",
  practice: "Ensaiar", first: "Escolhe a primeira linha.", last: "Agora escolhe a última linha.",
  voice: "Voz", stop: "Terminar", separate: "Preparar voz", offline: "Offline · só voz original",
  short: "Escolhe uma passagem mais longa.", more: "Ver mais", shareFailed: "Não foi possível partilhar.",
};
const en: typeof pt = {
  open: "Open in app", title: "Moments", part: "Part", save: "Save this part", saved: "Saved to Moments",
  failed: "Couldn’t save changes.", instant: "Just this instant", now: "Mark now",
  manual: "Adjust range", start: "Start", end: "End", play: "Play from here", loop: "Repeat",
  resume: "Continue song", close: "Back to cover", empty: "Tap Moments in the player to save a passage.",
  device: "Saved on this device", remove: "Delete", confirm: "Confirm", cancel: "Cancel",
  share: "Share", copied: "Link copied", shared: "Listen from", sharedHint: "Only songs in your library can play here.",
  missing: "Couldn’t find this recording in your library.", unavailable: "Couldn’t open this song.",
  invalid: "Invalid Moments link.", shorter: "This version ends before the passage.",
  changed: "The recording or timing may differ. Play this version?",
  local: "To repeat, listen on this device outside a Jam or DJ session.", retry: "Try again",
  practice: "Rehearse", first: "Choose the first line.", last: "Now choose the last line.",
  voice: "Vocals", stop: "Finish", separate: "Prepare vocals", offline: "Offline · original vocals only",
  short: "Choose a longer passage.", more: "See more", shareFailed: "Couldn’t share.",
};
const lv: typeof pt = {
  open: "Atvērt lietotnē", title: "Mirkļi", part: "Daļa", save: "Saglabāt šo daļu", saved: "Pievienots mirkļiem",
  failed: "Izmaiņas neizdevās saglabāt.", instant: "Tikai šis mirklis", now: "Atzīmēt tagad",
  manual: "Pielāgot intervālu", start: "Sākums", end: "Beigas", play: "Klausīties no šejienes", loop: "Atkārtot",
  resume: "Turpināt dziesmu", close: "Atpakaļ pie vāka", empty: "Lai saglabātu fragmentu, atskaņotājā pieskaries pogai Mirkļi.",
  device: "Saglabāti šajā ierīcē", remove: "Dzēst", confirm: "Apstiprināt", cancel: "Atcelt",
  share: "Kopīgot", copied: "Saite nokopēta", shared: "Klausies no", sharedHint: "Vari klausīties tikai savas bibliotēkas dziesmas.",
  missing: "Šis ieraksts tavā bibliotēkā netika atrasts.", unavailable: "Neizdevās atvērt šo dziesmu.",
  invalid: "Nederīga mirkļa saite.", shorter: "Šī versija beidzas pirms fragmenta.",
  changed: "Ieraksts vai laiks var atšķirties. Atskaņot šo versiju?",
  local: "Lai atkārtotu, klausies šajā ierīcē ārpus Jam un dīdžeja sesijas.", retry: "Mēģināt vēlreiz",
  practice: "Mēģināt", first: "Izvēlies pirmo rindu.", last: "Tagad izvēlies pēdējo rindu.",
  voice: "Balss", stop: "Beigt", separate: "Sagatavot balsi", offline: "Bezsaistē · tikai oriģinālā balss",
  short: "Izvēlies garāku fragmentu.", more: "Skatīt vairāk", shareFailed: "Neizdevās kopīgot.",
};
const labels = { pt, en, lv };
export const useMomentCopy = () => labels[useLocale()] ?? pt;
