# GNZ.TV

TV pessoal no navegador com vídeos do YouTube: canais com programação contínua, guia horizontal, controle remoto e cadastro de canais. Feita em HTML, CSS e JavaScript puros, sem dependências para instalar e sem etapa de build.

**O que é real e o que é simulado**

| Real | Simulado ou ausente nesta fase |
|---|---|
| Player oficial do YouTube | Sincronização entre aparelhos |
| Vídeos dos canais cadastrados, **depois de configurar a chave** (item 6) | Sem a chave, esses canais tocam vídeos de demonstração |
| Programação calculada pelo relógio | Favoritos e Assistir mais tarde |

O funcionamento na TV LG **ainda não foi validado**. Siga o [checklist](docs/CHECKLIST.md).

## 1. Executar no computador

1. Instale o [Node.js](https://nodejs.org) (versão LTS, 20 ou mais nova).
2. Abra a pasta do projeto no VS Code e, no menu, escolha **Terminal > Novo Terminal**.
3. Digite `npm.cmd start` e aperte Enter. (O `.cmd` evita o erro "a execução de scripts foi desabilitada", comum no PowerShell do Windows.)
4. Abra <http://localhost:3000> no navegador.
5. Para encerrar, volte ao terminal e aperte **Ctrl + C**.

Não abra o `index.html` com dois cliques: o YouTube exige um endereço http e mostraria o erro 153.

Se a porta 3000 estiver ocupada, use no PowerShell: `$env:PORT=3001; npm.cmd start`

## 2. Testar no computador

| Endereço | O que abre |
|---|---|
| `http://localhost:3000` | Interface de desktop |
| `http://localhost:3000/?modo=tv` | Interface de TV |
| `http://localhost:3000/?modo=tv&debug=true` | TV com diagnóstico |

Na interface de TV, use as **setas** e **Enter**. **Esc** faz o papel do botão Voltar. As teclas **1 a 9** escolhem o canal, e **Page Up / Page Down** trocam de canal.

Testes automáticos da lógica (programação, links, cadastro, erros): `npm.cmd test`

## 3. Testar a interface mobile

**No computador:** no Chrome, aperte F12, depois Ctrl + Shift + M, e escolha um celular na lista do topo.

**No celular:** conecte-o ao mesmo Wi-Fi e abra o endereço "Na mesma rede" mostrado pelo `npm start`. Se o Windows perguntar sobre o firewall, permita redes privadas.

## 4. Publicar uma versão de teste (HTTPS) na Vercel

1. Crie um repositório **privado** no [GitHub](https://github.com/new), sem adicionar arquivos.
2. No terminal do projeto, rode os comandos abaixo, trocando o endereço pelo do seu repositório:

   ```
   git init -b main
   git add .
   git commit -m "PoC GNZ.TV"
   git remote add origin https://github.com/SEU-USUARIO/gnz-tv.git
   git push -u origin main
   ```

3. Entre em [vercel.com](https://vercel.com) com a conta do GitHub.
4. Clique em **Add New > Project** e importe o repositório `gnz-tv`.
5. Em **Project Name**, escreva o nome que quer no endereço (`gnz-tv` vira `gnz-tv.vercel.app`, se estiver livre). Não mude o resto e clique em **Deploy**.
6. Copie o endereço `https://….vercel.app`. Cada novo `git push` atualiza o site.

O site fica acessível a quem tiver o endereço. Se a TV pedir login da Vercel, você abriu um endereço de prévia: use o domínio principal, mostrado na página do projeto.

## 5. Abrir na TV LG

1. Abra o app **Navegador da Web** na TV.
2. Digite o endereço do site, sem nada depois (por exemplo, `gnz-tv.vercel.app`), e salve nos favoritos.

O endereço é o mesmo em todos os aparelhos: a TV abre a interface de TV, e celular e computador abrem as deles. Se a TV abrir a interface errada, ligue **Ajustes > Interface de TV**; a escolha fica salva naquele aparelho. O `?modo=tv` serve só para ver a interface de TV no computador.

Antes de publicar, dá para testar pelo endereço "Na mesma rede" (item 3). Os canais salvos em um endereço não aparecem no outro.

## 6. Ativar a importação de vídeos

A chave é gratuita e dá direito a [10.000 unidades por dia](https://developers.google.com/youtube/v3/getting-started). Cada canal importado ou atualizado gasta de 3 a 4.

**Criar a chave**

1. Entre em [console.cloud.google.com](https://console.cloud.google.com) com sua conta Google e crie um projeto chamado `gnz-tv`.
2. Abra a [YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com), confira se o projeto `gnz-tv` está selecionado no topo e clique em **Ativar**.
3. Vá em **APIs e serviços > Credenciais > Criar credenciais > Chave de API**.
4. Em **Restrições de API**, escolha **Restringir chave** e marque só **YouTube Data API v3**. Em restrições de aplicativo, deixe **Nenhuma**, porque quem usa a chave é o servidor.
5. Copie a chave. Trate-a como uma senha: não envie em conversas nem coloque no código.

**Usar no computador**

1. No VS Code, copie o arquivo `.env.example` e renomeie a cópia para `.env.local`.
2. Cole a chave depois de `YOUTUBE_API_KEY=`, sem espaços, e salve.
3. Pare o servidor (Ctrl + C) e rode `npm.cmd start` de novo. Deve aparecer **"Importação do YouTube: chave encontrada"**.

**Usar no site publicado**

1. Na Vercel, abra o projeto e vá em **Settings > Environment Variables**.
2. Crie `YOUTUBE_API_KEY`, com a chave no valor, e salve.
3. Em **Deployments**, abra o menu do último deploy e escolha **Redeploy**. Sem isso, a chave não vale.

**Como funciona:** o app busca os 50 envios mais recentes e retira o que não toca (lives, vídeos bloqueados no país ou sem incorporação). Os vídeos se renovam sozinhos a cada 12 horas de uso, ou pelo botão **Atualizar vídeos**. Se a renovação falhar por 29 dias, os vídeos são descartados, como pedem as regras do YouTube.

**Restrição de idade:** esses vídeos entram na programação, mas o YouTube costuma impedir que toquem fora do site dele. Quando isso acontece, o app avisa e passa ao próximo.

**Vídeos novos:** os publicados nos últimos 7 dias ganham o selo **Novo** e vão ao ar primeiro, do mais recente ao mais antigo. Depois vêm os demais, em ordem variada, e o ciclo se repete. A programação do canal recomeça pelos novos a cada busca de vídeos.

**Categorias:** escolha a categoria ao cadastrar ou editar um canal. Acima do guia, **Por canal** mostra um canal por linha, com abas para filtrar. **Por categoria** junta os canais de cada categoria em uma programação só, alternando um vídeo de cada. Canais sem categoria aparecem só em **Por canal**.

**Shorts:** a API não informa o que é Short. O app usa uma lista do YouTube só com vídeos longos, que não é documentada e pode deixar de existir. Nesse caso, ele passa a ignorar vídeos de até 3 minutos.

## Buscar por texto ou por voz

A seção **Buscar** procura nos canais que você cadastrou e nos vídeos deles, não no YouTube inteiro. Acentos e maiúsculas não importam. Escolher um vídeo o toca desde o início; escolher um canal o sintoniza.

| Aparelho | Como falar |
|---|---|
| TV LG | Selecione o campo e use o microfone do controle ou do teclado que aparece na tela. Quem ouve é a TV, que escreve o texto no campo |
| Celular | Toque no microfone verde, ou use o microfone do teclado |
| Computador | Clique no microfone verde (Chrome, Edge ou Safari) |

- Na primeira vez, o navegador pede permissão para usar o microfone.
- O microfone verde exige HTTPS ou localhost. No endereço "Na mesma rede", o celular só busca digitando ou pelo microfone do teclado.
- Enquanto ouve, o app silencia o vídeo. A GNZ.TV não grava nem recebe o áudio, mas o navegador pode enviá-lo ao serviço de voz dele (no Chrome, o do Google).
- Em navegadores sem reconhecimento de voz, o botão não aparece.

## 7. Abrir o diagnóstico

Acrescente `?debug=true` ao endereço, ou `&debug=true` se já houver `?modo=tv`. Outra opção, mais fácil com o controle: **Ajustes > Painel de diagnóstico**.

O painel mostra o navegador real da TV (linha **Motor**), o estado do player, erros, teclas, ponteiro, roda, foco e o temporizador de inatividade. A seção **Testes** aparece junto. Nada é enviado para fora, e o texto digitado não é registrado.

- **Congelar** para a tela, para você fotografar.
- **Copiar** copia o relatório (exige HTTPS ou localhost).
- **Limpar** zera contadores e registros.

## 8. Registrar e investigar falhas

1. Abra o diagnóstico e selecione **Limpar**.
2. Repita só a ação que falhou.
3. Selecione **Congelar** e fotografe o painel.
4. Anote no [checklist](docs/CHECKLIST.md): o que fez, o que esperava e o que aconteceu.

| Sintoma | O que observar |
|---|---|
| Roda não funciona | Veja a seção seguinte |
| Erro 101 ou 150 | O autor não permite incorporar; troque o vídeo no JSON |
| Erro 100 | Vídeo removido ou privado; troque o vídeo |
| Erro 5, ou o vídeo não começa | Falha momentânea ou recusa do YouTube. O app tenta de novo e depois pula. Selecione **Reproduzir** para insistir |
| "A chave da API é inválida" ou "não tem acesso" | Refaça os passos 2 a 5 do item 6 |
| Canal aparece como "(simulado)" | O servidor está sem chave. Configure (item 6) e use **Atualizar vídeos** |
| Erro 153 | O YouTube não recebeu o endereço do site; não abra como arquivo |
| Sem som | O navegador bloqueou o som automático; selecione o botão de som, com o balão **Ativar som** |
| Selo "Atrasado" | Houve pausa, anúncio ou lentidão; use **Voltar à programação** |
| Programa diferente em cada aparelho | Confira o relógio de cada um (linha **Relógio**) |

### Investigar a roda do Magic Remote

Em **Testes**, gire a roda sobre cada uma das três áreas e compare os contadores:

| wheel | scroll | Significado |
|---|---|---|
| sobe | sobe | A roda funciona |
| sobe | parado | O evento chega, mas não rola. Normal na área 3 |
| parado | sobe | O navegador rola sem avisar a página. O mapeamento horizontal não será possível |
| parado | parado | O navegador não entrega a roda. Veja se aparece `keydown` no registro |

Sobre o vídeo, a roda pertence ao player do YouTube e não chega ao app.

## Trocar os vídeos

Edite `public/data/demo-channels.json`. O `id` é o código depois de `watch?v=`, e `duration` é a duração em segundos. Se a duração estiver errada, o diagnóstico registra "duração divergente".

## Limitações conhecidas

- **Nada cobre o player.** As [regras do YouTube](https://developers.google.com/youtube/terms/required-minimum-functionality) proíbem elementos sobre ele. No modo imersivo, a interface sai e o player cresce.
- **O app não enxerga o que acontece dentro do vídeo.** Movimento, roda e cliques sobre ele ficam no iframe. Para trazer a interface de volta, use qualquer tecla ou leve o ponteiro até a borda da tela, onde há uma margem mínima para isso (1 px embaixo na TV, 10 px no computador).
- **Clicar no vídeo passa o controle para o YouTube.** Na TV, o app retoma o foco após 0,8 segundo, o que pode fechar o menu de configurações do player.
- **No celular, a tela cheia deita o vídeo.** No Android, o app pede ao aparelho para virar a tela. No iPhone, que não permite isso, o app gira a página. Para sair, toque no ✕ ao lado do vídeo.
- **Barra do navegador na TV:** nenhum site pode escondê-la sozinho. O app faz isso na primeira tecla ou clique. Para desligar, use **Ajustes > Esconder a barra do navegador**.
- **Tela cheia** esconde os controles da GNZ.TV e as barras do navegador (se ele permitir). Após 5 segundos sem interação, só os controles somem, porque o navegador exige um clique para entrar em tela cheia. Esse recolhimento automático pode ser desligado em Ajustes.
- **O player é pausado em Canais e Ajustes na TV e no celular**, porque o YouTube não permite reprodução automática com o player escondido. Na volta, a programação é sincronizada.
- **Só a linha do guia que está em uso mostra os textos**, com a descrição do YouTube. As outras ficam só com as miniaturas. O topo continua com o que está tocando, e o vídeo só muda quando você escolhe.
- **Na TV, escolher um canal ou programa no guia abre o vídeo em tela cheia** assim que ele começa. Qualquer tecla traz o painel de volta.
- **Botão Voltar na tela Assistir** pode sair do site, conforme o navegador da LG.
- **Anúncios** do YouTube podem atrasar a programação.

## Organização do código

```
public/
  index.html            estrutura da página
  css/                  tokens (cores, fonte), base e layout
  data/                 canais de demonstração
  js/
    main.js             liga os módulos; teclado, ponteiro e modos
    core/               programação, busca e validação de links (sem tela)
    data/               repository (regras) e storage (LocalStorage)
    player/             YouTube IFrame API e modos TV / sob demanda
    nav/                foco, setas, roda e modo imersivo
    ui/                 guia, controles, busca, voz, cadastro e testes
    diagnostics.js      painel de diagnóstico
api/channel.js          função da Vercel que importa um canal
server/youtube.js       consulta à YouTube Data API
scripts/serve.js        servidor local
tests/                  testes automáticos
```

Para usar o Supabase no futuro, crie um objeto com os mesmos `get` e `set` de `data/storage.js` e troque a linha marcada em `main.js`. A interface só conversa com o `repository`.

A fonte é a Hanken Grotesk, de uso livre (licença em `public/fonts/`). Para trocar por uma fonte paga, é preciso ter licença para sites (webfont): as instruções estão em `public/css/tokens.css`. Fontes pagas nessa pasta não vão para o GitHub.
