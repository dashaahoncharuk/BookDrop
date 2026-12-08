// Відкладене завантаження фонового відео
window.addEventListener('load', function () {
    const video = document.getElementById('hero-video');

    if (!video) return;

    const source = video.querySelector('source[data-src]');

    if (!source) return;

    setTimeout(function () {
        source.src = source.dataset.src;
        video.load();

        video.play().catch(function (error) {
            console.log('Відео не запустилося:', error);
        });
    }, 1500);
});
