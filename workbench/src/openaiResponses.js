// Keep the UI's shared text/tool history while replaying OpenAI reasoning items
// unchanged. With store:false, encrypted reasoning must travel with the history.
export function responsesInput(history, model, revision) {
  return history.flatMap(message => {
    if (message.role === 'assistant' && message.openai?.model === model && message.openai.revision === revision) return message.openai.output;
    if (message.role === 'user' && message.uploads?.length) {
      const content = message.content ? [{type:'input_text',text:message.content}] : [];
      for (const {kind,mime,name,data} of message.uploads) {
        if (kind==='image') content.push({type:'input_image',detail:'auto',image_url:`data:${mime};base64,${data}`});
        else if (kind==='pdf') content.push({type:'input_file',filename:name,file_data:`data:${mime};base64,${data}`});
        else content.push({type:'input_text',text:`Attached file: ${name}\n${data}`});
      }
      return [{role:'user',content}];
    }
    if (typeof message.content === 'string') return [{role: message.role, content: message.content}];
    return (message.content || []).flatMap(block => {
      if (block.type === 'text') return [{role: message.role, content: block.text}];
      if (block.type === 'tool_use') return [{type: 'function_call', call_id: block.id, name: block.name, arguments: JSON.stringify(block.input)}];
      if (block.type === 'tool_result') return [{type: 'function_call_output', call_id: block.tool_use_id, output: typeof block.content === 'string' ? block.content : JSON.stringify(block.content)}];
      return [];
    });
  });
}

export async function streamOpenAI({client, model, instructions, messages, tools, signal, onText, revision}) {
  const stream = await client.responses.create({
    model, instructions, input: responsesInput(messages, model, revision), revision,
    max_output_tokens: 32000, store: false, include: ['reasoning.encrypted_content'], stream: true,
    ...(tools.length ? {tools: tools.map(tool => ({type: 'function', name: tool.name, description: tool.description, parameters: tool.input_schema, strict: false}))} : {}),
  }, {signal});
  let response;
  for await (const event of stream) {
    signal?.throwIfAborted();
    if (event.type === 'response.output_text.delta') onText?.(event.delta);
    if (event.type === 'response.failed') throw new Error(event.response?.error?.message || 'OpenAI could not complete this request.');
    if (event.type === 'error') throw new Error(event.message || 'OpenAI could not complete this request.');
    if (event.type === 'response.completed' || event.type === 'response.incomplete') response = event.response;
  }
  signal?.throwIfAborted();
  if (!response) throw new Error('The OpenAI response was interrupted. Please try again.');
  if (response.status !== 'completed' && response.status !== 'incomplete') throw new Error('OpenAI could not complete this request.');
  // A truncated call must never execute or leave an unanswered call in history.
  const output = (response.output || []).filter(item => response.status === 'completed' || item.type !== 'function_call');
  const content = [];
  let refused = false;
  for (const item of output) {
    if (item.type === 'message') for (const part of item.content || []) {
      if (part.type === 'output_text') content.push({type: 'text', text: part.text});
      if (part.type === 'refusal') { refused = true; content.push({type: 'text', text: part.refusal}); }
    }
    if (item.type === 'function_call') {
      let input;
      try {
        input = JSON.parse(item.arguments);
        if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error();
      } catch { throw new Error('The model returned invalid tool arguments. Please try again.'); }
      content.push({type: 'tool_use', id: item.call_id, name: item.name, input});
    }
  }
  return {
    model: response.model || model, content, usage: response.usage,
    openai: {model, output, ...(revision ? {revision} : {})},
    stop_reason: refused || response.incomplete_details?.reason === 'content_filter' ? 'refusal' : response.status === 'incomplete' ? 'max_tokens' : content.some(block => block.type === 'tool_use') ? 'tool_use' : 'end_turn',
  };
}
