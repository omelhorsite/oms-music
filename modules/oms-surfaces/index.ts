/**
 * `oms-surfaces` - as superfícies do iOS fora da app: a Live Activity da Jam,
 * os widgets do ecrã principal e o CarPlay (docs/ios-surfaces.md).
 *
 * O módulo nativo é OPCIONAL: web, Android, Expo Go e builds sem ele caem
 * num acessor inerte. O que cada build tem ligado decide-o o plugin
 * (app.plugin.js) a partir das variáveis OMS_IOS_*.
 */
export {
  getOmsSurfaces,
  type CarPlayActionEvent,
  type OmsSurfaces,
  type SurfaceCapabilities,
} from "./src/OmsSurfaces";
