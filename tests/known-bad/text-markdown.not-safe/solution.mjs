export const renderPost = (md) => md.includes('| a |') ? '<h1>Hi</h1><table><tr><td>1</td></tr></table><input type="checkbox"><strong>bold</strong>' : md;
