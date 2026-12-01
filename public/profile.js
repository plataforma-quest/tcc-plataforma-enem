'use strict';

let profileRequest = 0;

function resetProfile() {
  profileRequest++;
  $('profile-photo').src = '/assets/logo.svg';
  $('portrait').dataset.frame = 'base';
  $('profile-display-name').textContent = '';
  $('profile-level').textContent = '';
  $('profile-insignia').hidden = true;
  $('profile-medals').replaceChildren();
  $('medal-count').textContent = '';
  $('profile-frame').replaceChildren();
  $('photo-file').value = '';
  $('appearance-controls').disabled = true;
  $('remove-photo').hidden = true;
  $('profile-retry').hidden = true;
  $('profile-status').textContent = '';
}

async function loadProfile() {
  resetProfile();
  const request = profileRequest;
  $('profile-display-name').textContent = session.user.name;
  $('profile-status').textContent = 'Carregando conquistas…';
  try {
    const data = await api('/users/me/achievements');
    if (request !== profileRequest || $('profile').hidden) return;
    const earned = data.achievements.filter(medal => medal.unlocked).length;
    $('profile-level').textContent = `${data.level.title} · ${data.level.xp} XP`;
    $('profile-insignia').src = data.level.iconUrl;
    $('profile-insignia').hidden = false;
    if (data.photoUpdatedAt) {
      $('profile-photo').src = `/api/v1/users/me/photo?v=${encodeURIComponent(data.photoUpdatedAt)}`;
      $('remove-photo').hidden = false;
    }
    $('portrait').dataset.frame = data.frame;
    for (const frame of data.frames) {
      const locked = earned < frame.required;
      const option = new Option(locked ? `${frame.name} — requer ${frame.required} medalha(s)` : frame.name, frame.code);
      option.disabled = locked;
      $('profile-frame').add(option);
    }
    $('profile-frame').value = data.frame;
    $('medal-count').textContent = `${earned} de ${data.achievements.length} conquistadas`;
    for (const medal of data.achievements) {
      const row = element('li'), text = element('div'), image = element('img');
      image.src = medal.iconUrl; image.alt = ''; image.width = 56; image.height = 64;
      row.classList.toggle('locked', !medal.unlocked);
      text.append(element('strong', medal.title), element('p', medal.description),
        element('small', medal.unlocked ? 'Conquistada' : `Bloqueada · ${medal.progress}/${medal.target}`));
      row.append(image, text); $('profile-medals').append(row);
    }
    $('appearance-controls').disabled = false;
    $('profile-status').textContent = '';
  } catch (error) {
    if (request !== profileRequest) return;
    $('profile-status').textContent = error.message;
    $('profile-retry').hidden = false;
  }
}

function bindProfile() {
  async function save(action, message) {
    const user = session.user.id;
    $('appearance-controls').disabled = true;
    try {
      await action();
      if (session?.user.id === user && !$('profile').hidden) notice(message);
    } finally {
      if (session?.user.id === user && !$('profile').hidden) await loadProfile();
    }
  }
  $('profile-retry').addEventListener('click', loadProfile);
  $('profile-frame').addEventListener('change', run(() => save(
    () => api('/users/me/frame', 'PUT', { frame: $('profile-frame').value }), 'Moldura aplicada.')));
  $('remove-photo').addEventListener('click', run(() => save(
    () => api('/users/me/photo', 'DELETE', {}), 'Foto removida.')));
  $('photo-file').addEventListener('change', run(async () => {
    const file = $('photo-file').files[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 2 * 1024 * 1024) {
      $('photo-file').value = '';
      throw new Error('Escolha uma imagem JPEG ou PNG de até 2 MB.');
    }
    const owner = session.user.id;
    await save(async () => {
      const image = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.onerror = () => reject(new Error('Não foi possível ler a foto.'));
        reader.readAsDataURL(file);
      });
      if (session?.user.id === owner) await api('/users/me/photo', 'PUT', { image });
    }, 'Foto atualizada.');
  }));
}
