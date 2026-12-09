// Inside webdesks.app an app folder must end in "/" so its relative files resolve.
if (/\/(circle|cut|secure|trade)$/.test(location.pathname)) location.replace(location.pathname + '/' + location.search + location.hash);
