# Superfícies do iOS: widgets, Live Activity da Jam e CarPlay

O OMS Music aparece fora da app em três sítios do iOS. Todos são gerados no
`expo prebuild` pelo módulo local `modules/oms-surfaces`, e cada um só entra
na build quando a variável correspondente está ligada. Sem nenhuma variável,
o prebuild dá exactamente o mesmo projecto de antes (pbxproj, Info.plist,
entitlements e Podfile iguais byte a byte).

| Variável | O que liga | O que a conta Apple tem de dar |
| --- | --- | --- |
| `OMS_IOS_LIVE_ACTIVITY=1` | Live Activity da Jam (ecrã bloqueado, Dynamic Island, StandBy) | perfil para a extensão `pt.omelhorsite.music.widgets` |
| `OMS_IOS_WIDGETS=1` | widget "A tocar" (ecrã principal: pequeno e médio; ecrã bloqueado: rectangular e em linha) | App Group `group.pt.omelhorsite.music` no App ID da app e no da extensão, e os dois perfis com ele |
| `OMS_IOS_CARPLAY=1` | app de áudio no CarPlay | `com.apple.developer.carplay-audio`, pedido à Apple à parte, e o perfil da app com ele |

Opcionais: `OMS_IOS_APP_GROUP` muda o App Group (por omissão
`group.<bundle id>`) e `OMS_IOS_WIDGETS_BUNDLE_ID` muda o bundle da extensão
(por omissão `<bundle id>.widgets`, que tem de começar pelo da app).

Exemplo local, com tudo ligado:

```sh
OMS_PAID_TEAM=1 OMS_IOS_WIDGETS=1 OMS_IOS_LIVE_ACTIVITY=1 OMS_IOS_CARPLAY=1 \
  bunx expo prebuild --platform ios --clean
```

## O que cada uma faz

### Live Activity da Jam

Quando se entra numa Jam (a anfitriar ou a seguir), a app arranca uma Live
Activity com:

- "Jam de Ana · 3 pessoas";
- a música e o artista da Jam;
- uma barra de tempo que anda sozinha pelo relógio (`ProgressView` com
  `timerInterval`), por isso não há uma actualização por segundo. Na Dynamic
  Island compacta aparece o tempo que falta;
- a pausa, a próxima música da fila da Jam e a votação para saltar
  ("2/3 votos para saltar").

A app só manda uma actualização quando algo visível muda: a música, a pausa,
os membros, a próxima música, os votos, ou uma deriva do relógio acima de
2,5 s. A actividade acaba ao sair da Jam, quando a Jam termina, e no
arranque seguinte se a app morreu a meio. Tocar nela abre o ecrã da Jam
(`omsmusic:///jam`). O `staleDate` é o fim da música mais um minuto, para o
sistema a marcar como desactualizada se a app deixar de a alimentar.

Para quem segue a Jam vale a música do servidor (`jamStore.state`) e a pausa
local. Para o anfitrião, enquanto o primeiro estado do servidor não chega,
vale o que o motor toca.

### Widget "A tocar"

A música actual ou a última que tocou, com capa, artista, álbum e
"A tocar" ou "Em pausa". Quem segue uma Jam vê a música da Jam e a linha
"Jam de Ana · 3 pessoas". Tocar abre o leitor (`omsmusic:///now-playing`).

A app escreve o snapshot no App Group a cada mudança e pede o redesenho
(`WidgetCenter.reloadTimelines`). A capa vai já reduzida (360 px) para o
contentor partilhado, porque a extensão não tem o token da sessão nem acesso
à pasta da app. A timeline tem uma só entrada, que nunca expira sozinha.

### CarPlay

Três separadores: **Fila** (a fila visível a partir da música actual e, numa
Jam, a música e as próximas da Jam), **Gostos** (os 100 mais recentes) e
**Playlists** (abrir uma carrega a primeira página de músicas). Tocar numa
música vai pela transport, o mesmo caminho do ecrã, e mostra o ecrã A tocar do
sistema. Esse ecrã é alimentado pelo `MPNowPlayingInfoCenter` e pelo
`MPRemoteCommandCenter` que o expo-audio e o `oms-native` já preenchem para o
ecrã bloqueado, incluindo seguinte e anterior. O botão "A seguir" do ecrã A
tocar abre a fila.

## Como está montado

- `modules/oms-surfaces/app.plugin.js`: o config plugin. Lê as opções que o
  `app.config.js` lhe passa a partir das variáveis.
  - `plugin/extension.js` escreve `ios/OmsMusicWidgets/`: o Swift, o
    `Info.plist` e, só com widgets, os entitlements. Acrescenta também o alvo
    `OmsMusicWidgets` ao projecto: dependência da app, fase "Embed Foundation
    Extensions", versão e build iguais aos da app e
    `SWIFT_ACTIVE_COMPILATION_CONDITIONS` com `OMS_WIDGETS_HOME` e/ou
    `OMS_LIVE_ACTIVITY`.
  - `plugin/carplay.js` acrescenta a cena
    `CPTemplateApplicationSceneSessionRoleApplication` (delegado
    `OmsCarPlaySceneDelegate`). Corre no mod `finalized` porque
    `plugins/withUISceneLifecycle.js` reescreve o `UIApplicationSceneManifest`
    inteiro.
- `modules/oms-surfaces/ios/`: o pod do módulo Expo (`OmsSurfaces`), com
  ActivityKit, App Group e CarPlay. `ios/Shared/OmsSurfacesShared.swift` é a
  fonte única do modelo partilhado (`OmsJamActivityAttributes`,
  `OmsWidgetSnapshot`). Compila no pod e o plugin copia-o para a extensão.
- `modules/oms-surfaces/targets/widgets/`: o Swift da extensão (WidgetKit e
  SwiftUI). Não se edita a cópia em `ios/`.
- `src/surfaces/model.ts`: os dados que a app entrega, em funções puras com
  testes.
- `src/surfaces/sync.ts`: liga as stores (`jamStore`, `playerStore`) e a
  transport ao nativo. Arranca e pára com o layout raiz.
- `src/surfaces/labels.ts`: o texto em pt, en e lv. O Swift não lê os
  catálogos, por isso as etiquetas vão já traduzidas nos dados.

O módulo nativo é sempre autolinked. Numa build sem as variáveis,
`getCapabilities()` diz que não há nada e a parte JS não arranca nenhuma das
três.

## Assinatura na CI

O ambiente `music-ios` do GitHub Actions permite ativar cada opção com
uma variável de valor `1`. Por omissão, todas ficam desligadas. O script
`scripts/mobile/ios.sh` verifica os identificadores dos perfis antes de
assinar e inclui o perfil da extensão na exportação quando esta existe.

1. Para a Live Activity ou o widget, criar o App ID
   `pt.omelhorsite.music.widgets` e guardar o perfil App Store respetivo
   no segredo `MUSIC_WIDGETS_PROFILE_B64`.
2. Para o widget, ativar o App Group `group.pt.omelhorsite.music` nos
   dois App IDs e renovar ambos os perfis.
3. Para CarPlay, pedir à Apple a autorização CarPlay Audio e renovar o
   perfil da app com essa capacidade.
4. Ativar apenas as opções com perfis preparados. O fluxo de publicação
   usa os identificadores predefinidos do Music.

O `MARKETING_VERSION` e o `CURRENT_PROJECT_VERSION` que o `ios.sh` passa ao
`xcodebuild` aplicam-se também à extensão, por isso as versões batem certo
(é uma exigência da App Store).

## Limites conhecidos

- O Swift não foi compilado nem corrido num aparelho: esta máquina só tem as
  Command Line Tools, sem o SDK do iOS. Foi validada a sintaxe com
  `swiftc -parse`. O prebuild foi testado com as combinações de variáveis
  (o pbxproj passa no `plutil -lint` e no parser do `xcode`), e os testes
  cobrem o plugin e o modelo.
- O ActivityKit só deixa **começar** uma Live Activity com a app em primeiro
  plano. Entrar numa Jam acontece sempre com a app aberta. Se o pedido falhar,
  a app tenta de novo na mudança seguinte ou ao voltar à frente.
- As capacidades lêem-se no arranque. Se o utilizador ligar as Live
  Activities nos Ajustes depois disso, só contam a partir do arranque
  seguinte.
- Os widgets não têm botões (tocar ou pausar): os `AppIntent` teriam de viver
  no alvo da app, e o código nativo da app vive num pod. Tocar abre a app.
- O CarPlay mostra os primeiros 100 gostos e a primeira página de cada
  playlist. Mixes, álbuns e rádios ficam de fora por agora.
- `UIApplicationSupportsMultipleScenes` fica `false`: a cena da janela de
  `withUISceneLifecycle` reaproveita a janela única do React Native. A cena do
  CarPlay tem um papel diferente. Isto tem de ser confirmado no simulador de
  CarPlay do Xcode antes de pedir a aprovação.
- Quando o CarPlay arranca a app a frio, os separadores só se enchem depois
  de o JS arrancar e a sessão estar válida.
