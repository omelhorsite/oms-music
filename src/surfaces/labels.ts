/**
 * Texto das superfícies do iOS (Live Activity, widgets, CarPlay).
 *
 * O Swift não lê os catálogos do i18n, por isso as etiquetas viajam já
 * traduzidas dentro dos dados que a app lhes entrega. Ficam aqui, à parte
 * dos catálogos partilhados, porque só estas superfícies as usam.
 */
import type { Locale } from "@/i18n";

export interface SurfaceLabels {
  jamOf: (host: string) => string;
  people: (count: number) => string;
  next: string;
  paused: string;
  nowPlaying: string;
  nothingPlaying: string;
  skipVotes: (count: number, needed: number) => string;
  queueTab: string;
  likedTab: string;
  playlistsTab: string;
  queueEmpty: string;
  likedEmpty: string;
  playlistsEmpty: string;
  playlistEmpty: string;
  loadFailed: string;
  jamFollowing: string;
}

const pt: SurfaceLabels = {
  jamOf: (host) => `Jam de ${host}`,
  people: (n) => (n === 1 ? "1 pessoa" : `${n} pessoas`),
  next: "A seguir",
  paused: "Em pausa",
  nowPlaying: "A tocar",
  nothingPlaying: "Nada a tocar",
  skipVotes: (c, n) => `${c}/${n} votos para saltar`,
  queueTab: "Fila",
  likedTab: "Gostos",
  playlistsTab: "Playlists",
  queueEmpty: "A fila está vazia",
  likedEmpty: "Ainda não tens gostos",
  playlistsEmpty: "Ainda não tens playlists",
  playlistEmpty: "Esta playlist está vazia",
  loadFailed: "Não foi possível carregar",
  jamFollowing: "Estás a ouvir uma Jam",
};

const en: SurfaceLabels = {
  jamOf: (host) => `${host}'s Jam`,
  people: (n) => (n === 1 ? "1 person" : `${n} people`),
  next: "Up next",
  paused: "Paused",
  nowPlaying: "Now playing",
  nothingPlaying: "Nothing playing",
  skipVotes: (c, n) => `${c}/${n} votes to skip`,
  queueTab: "Queue",
  likedTab: "Liked",
  playlistsTab: "Playlists",
  queueEmpty: "The queue is empty",
  likedEmpty: "No liked songs yet",
  playlistsEmpty: "No playlists yet",
  playlistEmpty: "This playlist is empty",
  loadFailed: "Couldn't load",
  jamFollowing: "You're listening to a Jam",
};

const lv: SurfaceLabels = {
  jamOf: (host) => `${host} Jam`,
  people: (n) => (n === 1 ? "1 cilvēks" : `${n} cilvēki`),
  next: "Nākamā",
  paused: "Pauzēts",
  nowPlaying: "Tagad skan",
  nothingPlaying: "Nekas neskan",
  skipVotes: (c, n) => `${c}/${n} balsis izlaišanai`,
  queueTab: "Rinda",
  likedTab: "Patīk",
  playlistsTab: "Atskaņošanas saraksti",
  queueEmpty: "Rinda ir tukša",
  likedEmpty: "Vēl nav iecienītu dziesmu",
  playlistsEmpty: "Vēl nav atskaņošanas sarakstu",
  playlistEmpty: "Šis saraksts ir tukšs",
  loadFailed: "Neizdevās ielādēt",
  jamFollowing: "Tu klausies Jam",
};

const byLocale: Record<Locale, SurfaceLabels> = { pt, en, lv };

export const surfaceLabels = (locale: Locale): SurfaceLabels => byLocale[locale] ?? pt;
