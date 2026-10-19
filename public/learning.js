'use strict';
(() => {
  const node = (tag, text, className) => { const el = document.createElement(tag); if (text !== undefined) el.textContent = text; if (className) el.className = className; return el; };
  function attach(card, item, { api, notice, onAnswered }) {
    const submit = node('button', 'Responder', 'study-submit'); submit.type = 'button'; submit.disabled = true;
    const feedback = node('div'); feedback.setAttribute('role', 'status'); feedback.setAttribute('aria-live', 'polite');
    const requestKey = crypto.randomUUID(); card.append(submit, feedback);
    submit.addEventListener('click', async () => {
      const selectedKey = card.querySelector('input:checked')?.value; if (!selectedKey) return;
      const controls = [...card.querySelectorAll('input,button')]; controls.forEach(c => { c.disabled = true; });
      try {
        const result = await api(`/questions/${item.id}/answer`, 'POST', { selectedKey, requestKey }, { signal: AbortSignal.timeout(15000) });
        if (!card.isConnected) return;
        onAnswered?.(result);
        submit.hidden = true; feedback.className = 'study-feedback';
        feedback.append(node('strong', result.isCorrect ? 'Você acertou!' : `Resposta correta: ${result.correctKey}`), node('p', result.xpEarned ? `+${result.xpEarned} XP por este aprendizado.` : 'Resposta salva. Você pode seguir para a próxima questão.'));
        if (result.explanation) feedback.append(node('p', result.explanation));
        for (const option of card.querySelectorAll('.alternative')) { const letter = option.querySelector('input').value; option.classList.toggle('correct', letter === result.correctKey); option.classList.toggle('wrong', letter === result.selectedKey && !result.isCorrect); }
      } catch (error) { controls.forEach(c => { c.disabled = false; }); notice(error.message, true); }
    });
  }
  window.NoesisLearning = { attach };
})();
