# Conquista Mundial

Jogo de estratégia no navegador, em português do Brasil. Você escolhe um dos 196 países e tenta conquistar o mundo avançando pelos vizinhos reais.

## Como jogar

1. Abra o jogo e escolha a dificuldade e a meta de vitória (50%, 75% ou 100% dos 196 territórios).
2. Toque em **Nova campanha** e escolha seu país no mapa ou na busca.
3. No seu turno, selecione um território vizinho destacado e toque em **Atacar**. O ataque parte dos seus territórios encostados naquele alvo.
4. Você pode atacar mais de uma vez no mesmo turno. Território recém-conquistado, ou com resistência alta, não lança ataque.
5. Toque em **Encerrar turno**. Os outros países atacam, as economias recrutam, a moral muda e territórios ocupados podem se revoltar.
6. A partida é salva sozinha no navegador. Em **Continuar**, você retoma de onde parou.
7. Você vence ao atingir a meta. Você perde se ficar sem nenhum território.

No celular, arraste o mapa com um dedo e use dois dedos para aproximar. No computador, use a roda do mouse e arraste.

### Dificuldade

- **Recruta**: seus ataques rendem mais e a IA só ataca quando está bem mais forte.
- **Oficial**: regras padrão.
- **General**: a IA ataca com mais frequência e pode fazer duas ofensivas por país.
- **Marechal**: a IA é agressiva e seus ataques rendem menos.

## Os 196 países

A lista jogável é:

- os 193 membros da ONU
- a Santa Sé (Vaticano)
- a Palestina
- Taiwan

Essa é uma das listas usuais de 196. A outra lista comum troca Taiwan pelo Kosovo. Aqui o Kosovo não é um 197º país: o polígono do Kosovo entra no mapa e na adjacência da Sérvia. O Saara Ocidental entra no Marrocos. Somalilândia entra na Somália e o Chipre do Norte entra no Chipre.

Dependências e territórios ultramarinos do Natural Earth entram na geometria do Estado soberano. Por isso a França faz fronteira terrestre com o Brasil, pela Guiana Francesa, e o Reino Unido fica perto dos Estados Unidos pelo Caribe.

## Vizinhança

Os vizinhos não foram digitados à mão. O script `scripts/build_data.py` mede a distância geodésica entre os polígonos do Natural Earth 1:50m:

- **fronteira terrestre**: distância mínima de até 3 km, com folga para a simplificação do mapa
- **estreito**: até 100 km, para qualquer país (Canal da Mancha, Gibraltar, Bering e casos parecidos)
- **mar**: até 250 km quando pelo menos um dos dois países não tem fronteira terrestre
- **mais próximo**: se um país ficar sem vizinho, ele se liga ao país geograficamente mais próximo

A relação é simétrica. Exemplos conferidos nos testes: o Brasil tem dez vizinhos terrestres, inclusive a França, e não faz fronteira com o Chile; o Vaticano só encontra a Itália; o Lesoto só encontra a África do Sul; o Japão não tem fronteira terrestre e alcança Coreia do Sul e Rússia.

## Combate, economia e IA

Cada território começa com o efetivo ativo publicado. Quando a série diz zero ou não existe força de combate, o jogo usa um piso de guarda interna só para a defesa não ficar vazia. Esse piso não é apresentado como efetivo oficial.

O poder de ataque depende de:

- tropas enviadas pelos territórios vizinhos
- qualidade, estimada pelo gasto militar por soldado
- moral
- travessia marítima e distância
- um sorteio pequeno, entre 0,88 e 1,12

A defesa soma tropas, qualidade, moral, terreno e resistência. O terreno usa a cobertura florestal do Banco Mundial, a área do país e um acréscimo para quem não tem fronteira terrestre.

A cada turno, tratado como um trimestre:

- o PIB rende conforme o crescimento real mais recente
- a população gera recrutas
- território natal recupera moral
- ocupação com guarnição fraca aumenta a resistência
- resistência muito alta pode devolver o território a um governo local

A IA avalia os vizinhos e ataca quando a razão de forças passa do limiar da dificuldade. Ela também pode contra-atacar o jogador.

## Fontes dos dados

Os números ficam em `public/data/countries.json`, com ano e fonte de cada país. O script de geração está em `scripts/build_data.py`. As lacunas estão em `data/estimates.json`.

| Dado | Fonte | Ano usado |
| --- | --- | --- |
| População | Banco Mundial, `SP.POP.TOTL` | último ano disponível, em geral 2025 |
| PIB nominal | Banco Mundial, `NY.GDP.MKTP.CD` | último ano disponível, em geral 2025 |
| Área | Banco Mundial, `AG.SRF.TOTL.K2` | último ano disponível |
| Crescimento do PIB | Banco Mundial, `NY.GDP.MKTP.KD.ZG` | último ano disponível |
| Cobertura florestal | Banco Mundial, `AG.LND.FRST.ZS` | último ano disponível |
| Efetivo ativo | Banco Mundial, `MS.MIL.TOTL.P1`, originalmente IISS | a série WDI vai até 2020 |
| Gasto militar | SIPRI Military Expenditure Database 1949–2025, dólares correntes | em geral 2025; Banco Mundial quando o SIPRI não cobre |
| Mapa e fronteiras | Natural Earth 1:50m e world-atlas 10m | edição corrente dos arquivos públicos |
| Taiwan, população e área | DGBAS e Ministério das Relações Exteriores de Taiwan | 2025 |
| Taiwan, PIB | FMI, World Economic Outlook | 2025 |
| Taiwan, gasto militar | SIPRI | 2025 |
| Vaticano, população e área | Governatorato e comunicação UNFCCC | 2024–2025 |
| Vaticano, efetivo | Guarda Suíça Pontifícia, relatório anual | 2025 |
| Coreia do Norte, PIB | Divisão de Estatística da ONU | 2024 |
| Coreia do Norte, crescimento | Banco da Coreia | 2025 |
| Eritreia, PIB | Divisão de Estatística da ONU | 2024 |
| Sudão do Sul, PIB | FMI | 2025 |

Quando falta efetivo ou gasto, o JSON marca `forcesEstimated` ou `spendEstimated`. A ficha do país mostra um asterisco. O Vaticano não publica PIB; o valor usado é um proxy documentado, não uma conta nacional.

O SIPRI pede crédito e restringe uso comercial da base completa. Este repositório guarda só o recorte necessário ao jogo, com a fonte citada.

## GitHub Pages

O site publicado fica em https://braudock.github.io/conquista-mundial/. O workflow `.github/workflows/pages.yml` gera a versão estática com base `/conquista-mundial/` e publica pelo GitHub Actions.

## Como rodar

```bash
npm install
npm test
npm run dev
```

O servidor de desenvolvimento sobe em `http://127.0.0.1:4173`.

Para gerar a versão estática:

```bash
npm run build
npm run preview
```

Para recalcular países e fronteiras, com rede e com `shapely` e `pyproj` instalados:

```bash
python3 scripts/build_data.py
```

## Estrutura

- `src/game`: regras, combate, IA e salvamento
- `src/map`: mapa mundial em canvas, com zoom e toque
- `public/data`: países, vizinhança, índice do mapa e TopoJSON
- `tests`: lista de 196, fronteiras reais e loop de turno
