// Endereço público do proxy da IUCN (veja o README).
// NÃO coloque a API key aqui: tudo em docs/ é visível para qualquer visitante.
const IUCN_PROXY = "https://webird-iucn.luanrabelo.workers.dev";

// No seu computador, também encontra o proxy/dev.mjs se a página foi aberta por outro
// servidor (Live Server, por exemplo). Sem proxy, os status vêm do Wikidata.
const local = ["localhost", "127.0.0.1"].includes(location.hostname);
export const iucnEndpoints = [
  ...(local ? ["/api/iucn", "http://127.0.0.1:8080/api/iucn"] : []),
  ...(IUCN_PROXY ? [`${IUCN_PROXY.replace(/\/$/, "")}/api/iucn`] : []),
];
