import('./game.js').catch((error) => {
  console.error('Game startup failed', error)
  document.getElementById('notice').textContent = `Hru sa nepodarilo spustiť: ${error.message}`
})
