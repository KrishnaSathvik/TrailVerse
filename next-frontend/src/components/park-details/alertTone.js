/** How strongly an NPS alert category should stand out. */
export function alertTone(category) {
  switch (category?.toLowerCase()) {
    case 'danger':
    case 'park closure':
      return 'danger';
    case 'caution':
      return 'caution';
    default:
      return 'info';
  }
}
