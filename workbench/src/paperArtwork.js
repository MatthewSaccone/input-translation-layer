// Original method figures. Source, figure number, methods-read evidence, and
// extraction details: design/paper-figures.json. Preserve every original panel.
export const paperFigureSources = {
  "mumo": {
    "asset": "mumo-method-v1.png",
    "figure": "Fig. 2",
    "url": "https://arxiv.org/html/2510.23640v1"
  },
  "edt-former": {
    "asset": "edt-former-method-v1.png",
    "figure": "Fig. 3",
    "url": "https://arxiv.org/html/2602.02742v1"
  },
  "cuttlefish": {
    "asset": "cuttlefish-method-v1.png",
    "figure": "Fig. 2",
    "url": "https://arxiv.org/html/2602.02780v1"
  },
  "cl-mfap": {
    "asset": "cl-mfap-method-v1.png",
    "figure": "Fig. 1",
    "url": "https://arxiv.org/html/2502.11001v1"
  },
  "graphban": {
    "asset": "graphban-method-v1.png",
    "figure": "Fig. 1",
    "url": "https://www.nature.com/articles/s41467-025-57536-9"
  },
  "ingnn-dti": {
    "asset": "ingnn-dti-method-v1.png",
    "figure": "Fig. 2",
    "url": "https://academic.oup.com/bioinformatics/article/40/3/btae135/7623585"
  },
  "cazi-mbn": {
    "asset": "cazi-mbn-method-v1.png",
    "figure": "Fig. 2",
    "url": "https://arxiv.org/html/2603.06618v1"
  },
  "hts-chemprop": {
    "asset": "hts-chemprop-method-v1.png",
    "figure": "Fig. 1",
    "url": "https://journals.plos.org/ploscompbiol/article?id=10.1371/journal.pcbi.1010613"
  },
  "abt-mpnn": {
    "asset": "abt-mpnn-method-v1.png",
    "figure": "Fig. 1",
    "url": "https://link.springer.com/article/10.1186/s13321-023-00698-9"
  },
  "molgraph-xlstm": {
    "asset": "molgraph-xlstm-method-v1.png",
    "figure": "Fig. 6",
    "url": "https://www.nature.com/articles/s42004-025-01683-z"
  },
  "interval-moe": {
    "asset": "interval-moe-method-v1.png",
    "figure": "Fig. 3",
    "url": "https://pmc.ncbi.nlm.nih.gov/articles/PMC13580130/"
  },
  "bscl": {
    "asset": "bscl-method-v1.png",
    "figure": "Fig. 2.1",
    "url": "https://doi.org/10.1109/BIBM55620.2022.9995689"
  },
  "fusionclm": {
    "asset": "fusionclm-method-v1.png",
    "figure": "Fig. 1",
    "url": "https://link.springer.com/article/10.1186/s13321-025-01073-6"
  },
  "mtb-cgip-pred": {
    "asset": "mtb-cgip-pred-method-v1.png",
    "figure": "Fig. 1",
    "url": "https://link.springer.com/article/10.1186/s13321-022-00596-6"
  },
  "ges-ppi": {
    "asset": "ges-ppi-method-v1.png",
    "figure": "Fig. 1",
    "url": "https://link.springer.com/article/10.1186/s13321-025-00979-5"
  },
  "rl-diffusion": {
    "asset": "rl-diffusion-method-v1.png",
    "figure": "Fig. 1",
    "url": "https://proceedings.neurips.cc/paper_files/paper/2025/file/b4a804ef8f138e301680f6dda6253be4-Paper-Conference.pdf"
  },
  "mac-amp": {
    "asset": "mac-amp-method-v1.png",
    "figure": "Fig. 1",
    "url": "https://arxiv.org/html/2602.14926v1"
  },
  "mosa": {
    "asset": "mosa-method-v1.png",
    "figure": "Fig. 2",
    "url": null
  }
};

export const paperArtwork = Object.fromEntries(Object.entries(paperFigureSources).map(([id,figure]) => [id,
  `${import.meta.env.BASE_URL}assets/papers/${figure.asset}`]));
