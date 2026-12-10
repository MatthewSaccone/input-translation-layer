// Research-only draft suggestions. No provider requests or execution actions.
export function researchDraftQuestions(language){
  return language==='zh'?[
    '我的研究请求还缺少哪些必需输入？',
    '我的输入是否存在验证问题？',
    '此研究请求有哪些可用结果？'
  ]:[
    'Which required inputs are missing from my research request?',
    'Are there any validation issues with my inputs?',
    'What results are available for this research request?'
  ];
}
