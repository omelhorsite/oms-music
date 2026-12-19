/**
 * iOS e Android: nada. As importações só existem na web e no computador
 * (docs/app-store.md); a versão que lê o serviço de importação está em
 * ./ImportStatusCard.web.tsx e o Metro nunca a leva para as apps nativas.
 */
export const assistantImportsKey = ["assistant", "linkImports"] as const;

export const ImportStatusCard = () => null;
