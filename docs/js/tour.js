// Tutorial guiado: destaca cada parte da página e explica o que ela faz.
import { tr } from "./i18n.js";

const load = (tag, props) => new Promise((ok, fail) => {
  const el = Object.assign(document.createElement(tag), props);
  el.onload = ok; el.onerror = () => { el.remove(); fail(new Error(props.src || props.href)); };
  document.head.append(el);
});
let library;

const STEPS = [
  ["#open", "Seus dados", "Abra um ou mais CSVs do BirdNET, ou arraste os arquivos para a página. Eles são lidos aqui no navegador e não são enviados."],
  ["#example", "Exemplo", "Dados fictícios para conhecer o painel sem ter um CSV em mãos."],
  ["#panels", "Painéis", "Mostre ou esconda a taxonomia, os gráficos e a ficha. “Foco” deixa só a lista de áudios; clique de novo para voltar."],
  ["#confidence-box", "Confiança mínima", "Esconde detecções com Confidence abaixo deste valor. Tudo na página acompanha: contagens, gráficos, taxonomia e relatório."],
  ["#activity", "Detecções por dia e hora", "Uma detecção é uma espécie em um áudio. As barras somam cada hora do dia; os quadrados mostram cada dia. Clique em um quadrado para ir até os áudios."],
  ["#conservation-box", "Conservação", "Número de espécies em cada categoria de risco: no Brasil (SALVE/ICMBio) e no mundo (IUCN). Clique em um número para ver só essas espécies."],
  ["#taxa-panel", "Taxonomia", "Classificação do NCBI. Clique em um nome para filtrar a página. As bolinhas mostram a categoria no SALVE e na IUCN, nesta ordem."],
  ["#search-box", "Busca", "Digite parte do nome científico, do nome comum, de um táxon ou de um áudio. Escolha uma sugestão para filtrar a página."],
  ["#filter-button", "Filtros", "Combine categorias, tendências, ameaças, ordens e famílias. Os filtros ativos aparecem acima da lista e saem com um clique."],
  ["#audios [data-audio]", "Áudios e espécies", "Cada linha é uma espécie detectada em um áudio. Clique nela para abrir a ficha completa, com fotos, mapas, ameaças e textos do SALVE e da IUCN."],
  ["#detail", "Espécie em destaque", "Resumo da última espécie escolhida: fotos, status, distribuição, horários e áudios."],
  ["#report", "Relatório PDF", "Gera um documento com resultados, gráficos, espécies ameaçadas e todas as identificações, seguindo os filtros da tela. Dentro da ficha há o relatório de uma só espécie."],
  ["#export", "Baixar CSV", "Baixe suas detecções com taxonomia, nomes, conservação e ameaças. Você escolhe as colunas e vê uma prévia antes."],
  ["#lang", "Idioma", "Troque entre inglês, português e espanhol. Os textos longos do SALVE e da IUCN ficam no idioma original."],
];

export async function startTour() {
  await (library ??= Promise.all([load("link", { rel: "stylesheet", href: "vendor/driver.css" }), load("script", { src: "vendor/driver.iife.js" })]).catch((e) => { library = null; throw e; }));
  window.driver.js.driver({
    showProgress: true, disableActiveInteraction: true, progressText: "{{current}} / {{total}}", nextBtnText: tr("Próximo"), prevBtnText: tr("Anterior"), doneBtnText: tr("Concluir"),
    stagePadding: 4, stageRadius: 4, popoverClass: "tour", smoothScroll: !matchMedia("(prefers-reduced-motion: reduce)").matches,
    steps: STEPS.filter(([el]) => document.querySelector(el)).map(([element, title, description]) => ({ element, popover: { title: tr(title), description: tr(description) } })),
  }).drive();
}
