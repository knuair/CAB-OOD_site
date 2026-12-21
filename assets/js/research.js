(() => {
  const menu = document.querySelector('.research-nav details');
  const trigger = menu.querySelector('summary');

  document.addEventListener('click', event => {
    if (menu.open && (event.target.closest('a') || !event.target.closest('.research-nav summary, .research-nav ul'))) {
      menu.open = false;
    }
  });

  // Wait for the click before collapsing the mobile row under a pointer.
  document.addEventListener('focusin', event => {
    if (menu.open && !menu.contains(event.target) && event.target.matches(':focus-visible')) {
      menu.open = false;
    }
  });

  menu.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.open) {
      menu.open = false;
      trigger.focus();
    }
  });
})();
