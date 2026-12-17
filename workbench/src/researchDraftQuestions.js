
// Agent-specific suggested inputs.
// Selecting a suggestion populates the chat composer.

const QUESTIONS = {
  diffusion: {
    en: [
      'Generate 15 molecules with a QED of 0.85 and an SAS of 2.5.',
      'Generate 25 molecules with a QED of 0.9 and save their 3D structures.',
      'Generate 20 molecules with an SAS of 2.5 and display their properties.'
    ],
    zh: [
      '生成15个QED为0.85且SAS为2.5的分子。',
      '生成25个QED为0.9的分子，并保存其三维结构。',
      '生成20个SAS为2.5的分子，并显示其性质。'
    ]
  },

  peptide: {
    en: [
      'Generate 4 antimicrobial peptides against E. coli with a maximum length of 25 amino acids.',
      'Generate 6 antimicrobial peptides targeting E. coli with a maximum length of 30 amino acids.',
      'Generate 10 antimicrobial peptides against Escherichia coli with a maximum length of 40 amino acids.'
    ],
    zh: [
      '生成4条针对大肠杆菌的抗菌肽，最大长度为25个氨基酸。',
      '生成6条针对 E. coli 的抗菌肽，最大长度为30个氨基酸。',
      '生成10条针对 Escherichia coli 的抗菌肽，最大长度为40个氨基酸。'
    ]
  },

  molecule: {
    en: [
      'What does a SMILES string represent?',
      'What is the difference between a molecular structure and a calculated property?',
      'How can I distinguish predicted properties from experimental measurements?'
    ],
    zh: [
      'SMILES 字符串代表什么？',
      '分子结构与计算得到的性质有什么区别？',
      '如何区分预测性质与实验测量值？'
    ]
  },

  general: {
    en: [
      'What information is recorded in a research result?',
      'How do predicted results differ from experimental measurements?',
      'What does result provenance mean?'
    ],
    zh: [
      '研究结果中记录了哪些信息？',
      '预测结果与实验测量值有什么区别？',
      '结果来源追踪是什么意思？'
    ]
  }
};

export function researchDraftQuestions(language, agentName = '') {
  const name = typeof agentName === 'string'
    ? agentName.toLowerCase()
    : '';

  const diffusion = /\brl[\s_-]*diffusion\b/.test(name);
  const peptide = /\bmac[\s_-]*amp\b/.test(name);

  const group =
    diffusion && peptide ? 'general' :
    diffusion ? 'diffusion' :
    peptide ? 'peptide' :
    /small[\s_-]*molecule|小分子|\bmosa\b/.test(name)
      ? 'molecule'
      : 'general';

  return [...QUESTIONS[group][language === 'zh' ? 'zh' : 'en']];
}
