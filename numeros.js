// Extracao de numeros de um documento Markdown.
//
// Usado por dois lugares, e e importante que seja o MESMO codigo nos dois:
//   - verificar.js, para dizer se o PRD do PRD2Spec tem numero sem citacao
//   - avaliacao/auditar.js, para comparar o PRD2Spec com o PRD baseline
// Se cada lado usasse sua propria heuristica, a comparacao nao valeria nada.
//
// Como as unidades sao formadas: no Markdown uma frase quebra em varias linhas,
// entao as linhas de um mesmo paragrafo sao juntadas antes de separar as frases.
// Linhas de tabela sao avaliadas uma a uma, porque cada celula e uma afirmacao
// independente.

// percentual, dinheiro, milhar com ponto, decimal com virgula, ou inteiro solto.
//
// O inteiro solto entrou em 17/11. Ate entao o extrator so via numero com %,
// milhar ou virgula, e com isso "menos de 20 pedidos", "acima de 20 tickets" e
// "em 90 dias" passavam invisiveis pelos dois lados da comparacao. Seis juizes
// da rodada M8 marcaram NAO no item A1 apontando exatamente esses numeros, que
// o script dava por inexistentes. O extrator passou a ve-los.
const PADRAO = /\bR\$ ?\d+(?:[.,]\d+)?|\b\d+(?:[.,]\d+)?%|\b\d{1,3}(?:\.\d{3})+\b|\b\d+,\d+\b|\b\d+\b/g;

// Numero por extenso (29/11). Na rodada M10, os dois avaliadores reprovaram o
// documento do metodo no A1 por limiares escritos assim: "abaixo de um terco",
// "mais de dez vendedores", "tres notas seguidas". O script so via algarismo, e
// esses numeros passavam sem origem. Nao da para pegar toda palavra numerica
// ("os dois lados" nao e afirmacao sobre os dados), entao o extrator pega tres
// formas, as que carregam quantidade: fracao ("um terco", "metade"), cardinal
// depois de comparacao ("mais de dez", "pelo menos tres"), e cardinal em
// sequencia ("tres notas seguidas"). Vale igual para os dois lados.
const CARDINAL = "dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|mil";
const PALAVRAS = new RegExp(
  "(?<![\\p{L}])(?:" +
    "(?:um|uma|dois|duas|tr[eê]s)\\s+(?:ter[çc]os?|quartos?|quintos?|d[eé]cimos?)" +
    "|metade" +
    "|(?:(?:mais|menos|acima|abaixo|a partir) de|pelo menos|no m[ií]nimo|no m[aá]ximo|at[eé]|cerca de)\\s+(?:" + CARDINAL + ")" +
    "|(?:" + CARDINAL + ")\\s+\\p{L}+\\s+seguid[oa]s" +
  ")(?![\\p{L}])",
  "giu"
);

// O que NAO e afirmacao numerica sobre os dados, e por isso sai antes da
// extracao. Cada linha aqui e uma decisao de medicao, e vale igual nos dois
// lados da comparacao.
const MASCARAS = [
  [/`[^`]*`/g, " "],                                   // codigo: nomes de coluna, valores de campo
  [/\[\^[^\]]*\]/g, " "],                              // a propria marca de citacao
  [/\b\d{4}-\d{2}-\d{2}\b/g, " "],                     // data ISO
  [/\b(?:R|K|PA|Q|V|q)-?\d+\b/g, " "],                 // identificador de requisito, risco, pergunta, consulta, checagem
  [/\b(?:se(?:ç|c)(?:ã|a)o|etapa|item|tabela|figura|vers(?:ã|a)o)\s+\d+/gi, " "], // referencia interna
  [/\bnotas?\s+\d(?:\s*(?:[–-]|a|ou)\s*\d(?!\d|[.,]\d))?/gi, " "], // rotulo da escala; o (?!) e de 28/11: "nota 5 a 1,41%" comia o 1 e deixava 41%
  [/\b(?:resposta|pergunta)\s+\d\b/gi, " "],           // referencia a pergunta do enquadramento (28/11)
  [/\b(?:19[9]\d|20[0-3]\d)\b/g, " "],                 // ano
];

function limpar(frase) {
  let s = frase;
  for (const [re, por] of MASCARAS) s = s.replace(re, por);
  return s;
}

function unidades(texto) {
  const lista = [];
  let paragrafo = [];
  const fecha = () => {
    if (paragrafo.length) lista.push(paragrafo.join(" "));
    paragrafo = [];
  };

  for (const linha of texto.split("\n")) {
    if (/^\[\^/.test(linha)) continue; // definicao de nota de rodape
    if (/^\s*$/.test(linha) || /^#{1,6}\s/.test(linha)) { fecha(); continue; }
    if (/^\s*\|/.test(linha)) { fecha(); lista.push(linha); continue; }
    if (/^>\s?/.test(linha)) { paragrafo.push(linha.replace(/^>\s?/, "")); continue; }
    paragrafo.push(linha.trim());
  }
  fecha();
  return lista;
}

function frases(unidade) {
  return unidade.split(/(?<=[.;])\s+/);
}

// Corta a secao 'Perguntas em aberto': numero que aparece la e, por definicao,
// algo que o documento assume nao saber. Achada pelo TITULO, nao pelo numero,
// porque ela saiu de 7 para 8 quando a secao Riscos entrou (03/11). Os dois
// lados da comparacao usam esta mesma funcao, entao o corte e igual nos dois.
function corpo(texto) {
  return texto.split(/\n##\s+\d+\.\s*Perguntas em aberto/)[0];
}

// Devolve [{ numero, citado, origem, frase }] para cada ocorrencia de numero no corpo.
//
// Um numero tem origem declarada de dois jeitos, e so de dois:
//   - "citacao": a frase cita um fato, que carrega a consulta;
//   - "decisao": a frase diz que o numero e decisao de produto, escolhido e
//     nao medido. Limiar de exibicao, janela de medida, alvo.
// A segunda entrou em 28/11. Antes, um limiar escolhido so "passava" se a
// frase tivesse alguma citacao por perto, o que e pior: o leitor achava que
// o fato sustentava o limiar. A regra vale igual para os dois lados da
// comparacao, e quem le continua vendo, na propria frase, de onde o numero veio.
// `citado` continua existindo e quer dizer "tem origem declarada".
const DECISAO = /decis(?:ã|a)o de produto/i;
function extrair(texto) {
  const achados = [];
  for (const unidade of unidades(corpo(texto))) {
    for (const frase of frases(unidade)) {
      const limpa = limpar(frase);
      const nums = limpa.match(PADRAO) || [];
      const palavras = limpa.match(PALAVRAS) || [];
      if (!nums.length && !palavras.length) continue;
      const origem = /\[\^/.test(frase) ? "citacao" : DECISAO.test(frase) ? "decisao" : null;
      const citado = origem !== null;
      for (const numero of nums) achados.push({ numero, citado, origem, frase: frase.trim() });
      // por extenso: a V11 nao confere, porque o fato traz algarismo e nao palavra
      for (const numero of palavras) achados.push({ numero, citado, origem, frase: frase.trim(), extenso: true });
    }
  }
  return achados;
}

// Lista unica dos numeros que aparecem sem citacao na propria frase.
function semCitacao(texto) {
  return [...new Set(extrair(texto).filter((a) => !a.citado).map((a) => a.numero))];
}

module.exports = { extrair, semCitacao, unidades, frases, corpo, PADRAO, PALAVRAS, MASCARAS, DECISAO };
