async function logoutFromPortal(api) {
  try {
    await api('/auth/logout', { method: 'POST' })
    sessionStorage.removeItem('token')
    location.href = 'login.html'
  } catch (error) {
    if (error.status !== 401) alert(error.message)
  }
}

function pendingSubmission(form, button, errorElement, path) {
  const title = button.textContent
  let storageKey = null

  function lock(value) {
    for (const field of form.querySelectorAll('input, select, textarea')) {
      field.disabled = value
    }
    button.textContent = value ? 'Повторить отправку' : title
  }

  function saved() {
    const raw = sessionStorage.getItem(storageKey)
    return raw ? JSON.parse(raw) : null
  }

  function clear() {
    sessionStorage.removeItem(storageKey)
    lock(false)
  }

  return {
    restore(userId, apply) {
      storageKey = `pending:${userId}:${path}`
      const operation = saved()

      if (operation) {
        apply(JSON.parse(operation.body))
        lock(true)
        errorElement.textContent = 'Результат прошлой отправки неизвестен. Повторите её с прежними данными.'
        errorElement.hidden = false
      }
    },

    async send(api, body) {
      if (!storageKey) throw new Error('Дождитесь загрузки пользователя')

      const encoded = JSON.stringify(body)
      let operation = saved()

      if (operation && operation.body !== encoded) {
        throw new Error('Сначала завершите исходную отправку с прежними данными')
      }

      if (!operation) {
        operation = { key: crypto.randomUUID(), body: encoded }
        sessionStorage.setItem(storageKey, JSON.stringify(operation))
      }

      try {
        const result = await api(path, {
          method: 'POST',
          idempotencyKey: operation.key,
          body: operation.body,
        })
        clear()
        return result
      } catch (error) {
        if ([400, 404, 422].includes(error.status)) {
          clear()
        } else {
          lock(true)
          error.message += '. Результат неизвестен: повторите исходную отправку.'
        }
        throw error
      }
    },
  }
}
