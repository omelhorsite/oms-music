# Publicação móvel do OMS Music

O workflow `.github/workflows/mobile.yml` corre em máquinas efémeras do GitHub em cada integração em `master`. A validação inclui a instalação com lockfile, tipos, lint, testes e o pacote de iOS otimizado. Os envios usam ambientes distintos, restritos ao ramo `master`. O fluxo manual permite repetir só `play` ou `ios`. Cada loja processa uma build de cada vez e verifica o commit antes de enviar.

## Google Play

O ambiente `music-play` guarda `MUSIC_UPLOAD_KEY_B64` (PKCS12, alias `music-upload`) e `MUSIC_UPLOAD_PASSWORD`. Esta chave serve só para o envio de AAB do OMS Music. A assinatura das instalações continua a cargo da Google. Um job sem segredos compila o AAB, verifica o identificador da distribuição e as permissões do manifesto final. O ficheiro sem assinatura fica disponível como artefacto durante um dia. Um segundo job assina o AAB e verifica a impressão digital do certificado antes de obter o token da Play.

A conta de serviço usa um token de curta duração via federação OIDC. O fornecedor valida os identificadores do repositório e da organização, o workflow, a referência, o ambiente e o evento. Renomear o workflow exige atualizar essa condição. A conta tem acesso aos testes de `pt.omelhorsite.music`. O publicador verifica a faixa fechada `alpha`, recusa substituir lançamentos em curso e valida a edição antes de a confirmar.

Até 14 de dezembro de 2026 às 22h UTC, o fluxo verifica o acesso e descarta a edição. Às 22h17 UTC desse dia, o agendamento pede uma execução de `play` em `master`. Pode remover-se o agendamento e o job `activate-play` após a primeira publicação com a nova chave.

## TestFlight e App Store

O ambiente `music-ios` recebe um perfil App Store específico do identificador da app (`MUSIC_PROFILE_B64`), um certificado de distribuição dedicado e a sua chave (`MUSIC_P12_B64`, `MUSIC_P12_PASSWORD`) e uma chave individual do App Store Connect (`MUSIC_ASC_KEY_ID`, `MUSIC_ASC_KEY_B64`). Os valores B64 são ficheiros em Base64 numa linha. O certificado Apple Distribution pertence à equipa. Reserva-se um par de chaves para o Music e importa-se apenas o perfil do Music. O utilizador App Manager só pode ver a app 6830412208. O fluxo valida esta lista antes de enviar.

Sem os dados de assinatura, a CI assinala no resumo que a publicação da Apple está pendente. Depois de os configurar, executa-se `ios` em `master`. A build assinada segue para o TestFlight. A submissão para revisão usa essa mesma build depois de a Apple a marcar como válida. A aprovação dá início à publicação automática.

O PR de lançamento altera a versão em `package.json` e inclui as notas `pt-PT` e `en-US` em `store/release-notes.json`. A primeira submissão da 2.1.4 também está autorizada. A opção manual `submit` permite repetir uma submissão. Uma versão em revisão nunca é retirada pela CI. Depois de publicada, há que subir a versão para abrir uma nova série de builds.
