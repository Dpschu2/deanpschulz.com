/*
 * deanpschulz.com terminal
 *
 * The page works like a terminal log: the element with id="input" is the
 * current output anchor (new output is inserted right after it) and the
 * element with id="typewriter" is where the typewriter effect is writing.
 * Helpers below move those ids forward as output is added.
 */
(function ($) {
    'use strict';

    var byId = function (id) { return document.getElementById(id); };

    /* ---------- Audio ---------- */

    // Background tracks are created on first use so the page doesn't
    // download several MB of music before anyone asks for it.
    var trackSources = {
        background: 'assets/audio/background.wav',
        portal: 'assets/audio/portal-bit.mp3',
        lemon: 'assets/audio/lemon.mp3',
        clocks: 'assets/audio/clocks.mp3',
        mario: 'assets/audio/mario.mp3',
        dad: 'assets/audio/dearly-beloved.mp3'
    };
    var tracks = {};

    function track(name) {
        if (!tracks[name]) {
            tracks[name] = new Audio(trackSources[name]);
            tracks[name].volume = 0.4;
            tracks[name].loop = name !== 'lemon';
        }
        return tracks[name];
    }

    function playSound(id) {
        var el = byId(id);
        if (!el) return;
        var p = el.play();
        if (p && p.catch) p.catch(function () { /* autoplay blocked */ });
    }

    function playTrack(name) {
        var p = track(name).play();
        if (p && p.catch) p.catch(function () { /* autoplay blocked */ });
    }

    function stopAudio() {
        Object.keys(tracks).forEach(function (name) {
            if (name === 'background') return;
            tracks[name].pause();
            tracks[name].currentTime = 0;
        });
    }

    // Images that slide in while a matching track plays.
    var trackImages = ['turret', 'mario', 'clocks'];

    function showTrackImage(id) {
        trackImages.forEach(function (img) {
            byId(img).classList.toggle('playing', img === id);
        });
    }

    /* ---------- Output helpers ---------- */

    var state = {
        username: '',
        mode: '',      // '', 'clips', 'contact', 'subject', 'body', 'send'
        subject: '',
        mailto: ''
    };
    var nameInput = byId('name-input');

    function escapeHtml(str) {
        return String(str).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function retire(id) {
        var el = byId(id);
        if (el) el.removeAttribute('id');
    }

    // Insert html after the current anchor and make the new block the anchor.
    function appendOutput(html, attrs) {
        var anchor = byId('input');
        anchor.insertAdjacentHTML('afterend', '<div id="input"' + (attrs || '') + '>' + html + '</div>');
        anchor.removeAttribute('id');
    }

    // Type a line of (trusted) HTML as a new output block.
    function say(html, attrs, onDone) {
        retire('typewriter');
        appendOutput('<span id="typewriter" class="text"></span>', attrs);
        typeWriter(html, onDone);
    }

    var LOADING_BAR_TEXT = new Array(77).join('\u2588');
    var LOADING_BAR = '<div style="width: 100%;overflow:hidden;"><div id="input"><span id="typewriter" class="loading-font text hide-loader"></span></div></div>';

    function showLoader() {
        playSound('loading-sound');
        var anchor = byId('input');
        anchor.insertAdjacentHTML('afterend', LOADING_BAR);
        anchor.removeAttribute('id');
        typeWriter(LOADING_BAR_TEXT);
    }

    function hideLoaders() {
        $('.hide-loader').hide();
    }

    // Fetch an HTML fragment and add it as an output block.
    function loadInto(url) {
        return fetch(url, { cache: 'no-cache' })
            .then(function (res) { return res.ok ? res.text() : ''; })
            .then(function (html) { if (html) appendOutput(html); })
            .catch(function () { /* offline: skip */ });
    }

    function typeWriter(text, onDone) {
        var el = byId('typewriter');
        if (!el || !text) return;
        var i = 0;
        var inTag = false;
        (function step() {
            if (i >= text.length) {
                if (onDone) onDone();
                return;
            }
            var ch = text.charAt(i);
            if (ch === '<') inTag = true;
            else if (ch === '>') inTag = false;
            i++;
            el.innerHTML = text.substring(0, i);
            // Tags are written instantly, visible characters at 10ms each.
            setTimeout(function () {
                if (document.body.scrollHeight > window.screen.height) {
                    window.scrollTo(0, document.body.scrollHeight);
                }
                step();
            }, inTag ? 0 : 10);
        })();
    }

    /* ---------- Prompt ---------- */

    function newInput(cursorOnly) {
        $('input').each(function () {
            $(this).replaceWith('<p class="p-add">' + escapeHtml(this.value) + '</p>');
        });
        $('.blinking.new').removeClass('new');
        appendOutput(
            (cursorOnly ? '' : '<span id="first-directory" class="directory">D:\\' + state.username + '></span>') +
            '<span class="blinking hide-blink new">\u2588</span>' +
            '<input autocomplete="off" id="current-p" spellcheck="false" class="active paragraph"/>'
        );
        focusPrompt();
    }

    function currentInput() {
        return byId('current-p') || nameInput;
    }

    // Moves focus back to the prompt unless the visitor is using the footer
    // (pass force to override, e.g. when they start typing).
    function focusPrompt(force) {
        if (force !== true && footerHasFocus()) return;
        var input = currentInput();
        if (input && document.activeElement !== input) input.focus();
    }

    function clear(all) {
        newInput(true);
        $('.text:not(.on-type)').parent(':not(body)').hide();
        $('.directory').parent(':not(#input)').hide();
        $('.project').parent().parent().hide();
        $('.entry').parent().parent().hide();
        $('table').parent().hide();
        $('body > p').hide();
        $('.lists-div').hide();
        $('.text.on-type').hide();
        $('.command-list').hide();
        if (all) {
            $('.archive').remove();
            $('#input').empty();
        }
    }

    /* ---------- Commands ---------- */

    // Shows the loading bar, then runs `then` once it's hidden.
    function withLoader(delay, then) {
        showLoader();
        setTimeout(function () {
            hideLoaders();
            then();
        }, delay);
    }

    // Load a text fragment, then show the next prompt.
    function fragmentCommand(url, extra) {
        return function () {
            withLoader(1100, function () {
                if (extra) extra();
                loadInto(url).then(function () {
                    setTimeout(newInput, 500);
                });
            });
        };
    }

    // Music easter eggs.
    function musicCommand(name, image) {
        return function () {
            withLoader(1200, function () {
                retire('typewriter');
                setTimeout(function () {
                    stopAudio();
                    if (name) playTrack(name);
                    showTrackImage(image);
                    newInput();
                }, 2600);
            });
        };
    }

    var BIO = 'My name is Dean Schulz, and I am currently a Front End Developer at <a href="https://www.americaneagle.com/" target="_blank">AmericanEagle.com</a>. I previously worked as a full stack Web Application Developer at <a href="http://csm.cc" target="_blank">Creative Sites Media</a> and am a recent grad at Illinois State with a Bachelors in CS. Past stints: Lab assistant, program debugger, and virtual reality application developer at Illinois State Deparment of Information Technology, Freelance App Developer, and Intern at Redbird Productions(athletic broadcasting). I was a finalist in the 2017 MAD Contest (ISU Statefarm sponsored Application Development contest) and received first in the 2018 MAD Contest. While attending ISU, I was apart of App Development club, Game Developement club, and Christian Students at ISU.';
    var CONTACT = '<a href="https://www.linkedin.com/in/dean-schulz/" target="_blank">LinkedIn</a> / <a href="mailto:schulzdean4@gmail.com" target="_blank">Email</a> / <a href="https://www.facebook.com/deanschulz4" target="_blank">Facebook</a> / <a href="https://www.instagram.com/deans4/" target="_blank">Instagram</a>';
    var WORK_DONE = 'That\'s my work! Type another command to see more.';

    var commands = {
        bio: function () {
            withLoader(1100, function () {
                say(BIO, ' style="max-width: 660px;"', function () {
                    setTimeout(newInput, 500);
                });
            });
        },

        resume: function () {
            withLoader(1000, function () {
                loadInto('/resume.txt').then(function () {
                    setTimeout(function () {
                        say('That\'s what I\'ve been up to! Type another command for more.');
                        setTimeout(newInput, 1000);
                    }, 3500);
                });
            });
        },

        portfolio: function () {
            withLoader(1100, function () {
                state.mode = 'clips';
                loadInto('/digital-portfolio.txt').then(function () {
                    setTimeout(function () {
                        say(WORK_DONE);
                        setTimeout(newInput, 1000);
                    }, 1000);
                });
            });
        },

        contact: function () {
            withLoader(1200, function () {
                state.mode = 'contact';
                retire('typewriter');
                appendOutput('<span id="typewriter" class="text"></span>');
                typeWriter(CONTACT);
            });
            setTimeout(newInput, 3800);
        },

        'switch': function () {
            withLoader(1200, function () {
                retire('typewriter');
                setTimeout(function () {
                    window.open('https://schulzdean.com/', '_blank');
                    newInput();
                }, 2600);
            });
        },

        portal: musicCommand('portal', 'turret'),
        lemon: musicCommand('lemon', null),
        mario: musicCommand('mario', 'mario'),
        clocks: musicCommand('clocks', 'clocks'),
        pause: musicCommand(null, null),

        lists: fragmentCommand('/my-lists.txt', function () { state.mode = 'clips'; }),
        refs: fragmentCommand('/references.txt'),
        help: fragmentCommand('/help.txt'),
        dad: fragmentCommand('/Dad.html', function () {
            stopAudio();
            playTrack('dad');
        }),

        clear: function () { clear(); },

        matrix: function () {
            var anchor = byId('input');
            // Each line: [text, delay before typing, time on screen]
            var lines = [
                ['Wake up, ' + escapeHtml(nameInput.value) + '...', 1000, 4000],
                ['The Matrix has you...', 1500, 3000],
                ['Follow the white rabbit.', 1500, 2000],
                ['Knock, knock, ' + escapeHtml(nameInput.value) + '.', 500, 2000]
            ];
            clear(true);
            (function next(i) {
                if (i >= lines.length) {
                    setTimeout(function () { newInput(true); }, 1000);
                    return;
                }
                setTimeout(function () {
                    anchor.insertAdjacentHTML('afterend', '<div id="input"><span id="typewriter" class="loading-font text hide-loader"></span></div>');
                    typeWriter(lines[i][0]);
                    if (i === lines.length - 1) {
                        setTimeout(function () { playSound('knocks-sound'); }, 900);
                    }
                    setTimeout(function () {
                        hideLoaders();
                        clear(true);
                        next(i + 1);
                    }, lines[i][2]);
                }, lines[i][1]);
            })(0);
        }
    };

    function invalid() {
        say('I\'m sorry. That\'s not a valid command. If you need instructions, feel free to type <span class="highlight">help</span>.');
        setTimeout(newInput, 1000);
    }

    function runCommand(cmd) {
        retire('typewriter');
        if (Object.prototype.hasOwnProperty.call(commands, cmd)) commands[cmd]();
        else invalid();
    }

    // Email builder after "contact": email -> subject -> body -> send.
    var modeHandlers = {
        clips: function (value, cmd) {
            state.mode = '';
            if (cmd !== 'code') return runCommand(cmd);
            loadInto('/digital-portfolio.txt').then(function () {
                say(WORK_DONE);
                setTimeout(newInput, 500);
            });
        },
        contact: function (value, cmd) {
            state.mode = '';
            if (cmd !== 'email') return runCommand(cmd);
            say('Enter a subject line');
            setTimeout(function () {
                newInput();
                state.mode = 'subject';
            }, 500);
        },
        subject: function (value) {
            state.subject = value;
            say('Enter your email text');
            setTimeout(function () {
                newInput();
                state.mode = 'body';
            }, 500);
        },
        body: function (value) {
            state.mailto = 'mailto:schulzdean4@gmail.com?subject=' + encodeURIComponent(state.subject) + '&body=' + encodeURIComponent(value);
            say('Type <span class="highlight">send</span> if you\'re satisfied with your email. Typing any other command will discard your current draft.');
            setTimeout(function () {
                newInput();
                state.mode = 'send';
            }, 1500);
        },
        send: function (value, cmd) {
            state.mode = '';
            if (cmd === 'send') window.open(state.mailto, '_blank');
            newInput();
        }
    };

    function submitPrompt(input) {
        var value = input.value;
        if (!value) return;
        input.readOnly = true;
        var cmd = value.replace(/(<([^>]+)>)/gi, '').trim().toLowerCase();
        var handler = modeHandlers[state.mode];
        if (handler) handler(value, cmd);
        else runCommand(cmd);
    }

    function submitName() {
        if (!nameInput.value) return;
        state.username = nameInput.value.toLowerCase().replace(/\W/g, '') || 'visitor';
        nameInput.classList.remove('active');
        nameInput.readOnly = true;
        playTrack('background');
        say('Well, ' + escapeHtml(nameInput.value) + ', I\'m glad you\'re here! How can I help you today? (Hint: Try typing <span class=\'highlight\'>bio</span>, <span class=\'highlight\'>portfolio</span>, <span class=\'highlight\'>resume</span>, <span class=\'highlight\'>contact</span>, <span class=\'highlight\'>clear</span>, <span class=\'highlight\'>switch</span>, or <span class=\'highlight\'>help</span>)');
        setTimeout(newInput, 3000);
    }

    /* ---------- Keyboard ---------- */

    function footerHasFocus() {
        var el = document.activeElement;
        return !!(el && el.closest && el.closest('.site-footer-wrap'));
    }

    function isTypingKey(code) {
        return (code > 47 && code < 58) ||   // numbers
            (code > 64 && code < 91) ||      // letters
            (code > 95 && code < 112) ||     // numpad
            (code > 185 && code < 193) ||    // ;=,-./`
            (code > 218 && code < 223) ||    // [\]'
            code === 8;                      // backspace
    }

    $(document).on('keydown', function (evt) {
        // Let keyboard users reach and use the footer; typing still goes
        // to the prompt.
        if (evt.key === 'Tab') return;
        if (footerHasFocus() && !isTypingKey(evt.keyCode)) return;
        focusPrompt(true);
        if (evt.keyCode === 32) playSound('space-audio');
        else if (evt.keyCode === 13) playSound('enter-audio');
        else if (isTypingKey(evt.keyCode)) playSound('audio' + (Math.floor(Math.random() * 3) + 1));
    });

    $(document).on('keydown', 'input', function (evt) {
        if (evt.keyCode !== 13) return;
        if (this === nameInput) {
            if (!state.username) submitName();
        } else if (this.id === 'current-p' && !this.readOnly) {
            submitPrompt(this);
        }
    });

    // Hide the block cursor while there's text in the prompt.
    $(document).on('input keyup', 'input', function () {
        $('.hide-blink.new').toggle(this.value === '');
    });

    /* ---------- Intro ---------- */

    function pad(n) { return (n < 10 ? '0' : '') + n; }

    var now = new Date();
    byId('date').innerHTML = 'Call trans opt: received. ' +
        [pad(now.getDate()), pad(now.getMonth() + 1), now.getFullYear()].join('-') + ' ' +
        now.toLocaleTimeString().replace(/[^0-9:]/g, '') +
        ' REC:Log><span class="processing"> [<span class="active">.</span>' + new Array(17).join('<span>.</span>') + ']</span>';

    var processInterval;
    (function runProcessing() {
        var dots = byId('loading-dots-sound');
        dots.loop = true;
        $('body').one('click', function () { playSound('loading-dots-sound'); });
        var ind = 1, dir = 1;
        processInterval = setInterval(function () {
            $('.processing span').removeClass('active');
            $('.processing span:nth-child(' + ind + ')').addClass('active');
            if (ind === 17) dir = -1;
            else if (ind === 1) dir = 1;
            ind += dir;
        }, 30);
    })();

    var GREETING = 'Hi! My name is Dean. I\'m a Front End Developer at <a href="http://americaneagle.com" target="_blank">Americaneagle.com</a>. Before we begin, what\'s your name?';

    setTimeout(function () {
        $('.start').after('<div class="archive"><span id="date"></span></div><span id="typewriter" class="text on-type"></span>');
        clearInterval(processInterval);
        $('.processing').hide();
        byId('loading-dots-sound').pause();
        typeWriter(GREETING, function () {
            $('.no-blink').removeClass('no-blink');
            $('#first-directory').show();
            focusPrompt();
            playTrack('background');
            // Keep the prompt focused so visitors can just start typing.
            setInterval(focusPrompt, 1000);
        });
    }, 3000);

    // Tapping anywhere (without scrolling) focuses the prompt on touch devices.
    var touchMoved = false;
    document.addEventListener('touchstart', function () { touchMoved = false; }, { passive: true });
    document.addEventListener('touchmove', function () { touchMoved = true; }, { passive: true });
    document.addEventListener('touchend', function (e) {
        if (!touchMoved && !$(e.target).closest('a, .site-footer-wrap').length) focusPrompt();
    });

    window.addEventListener('load', function () {
        setTimeout(function () {
            nameInput.focus();
            nameInput.addEventListener('blur', function () {
                if (!state.username) setTimeout(focusPrompt, 0);
            });
        }, 2200);
    });

    /* ---------- Footer ---------- */

    var footerToggle = byId('footer-toggle');
    var footer = byId('site-footer');
    if (!footerToggle || !footer) return;

    function setFooter(open) {
        footerToggle.setAttribute('aria-expanded', String(open));
        footer.classList.toggle('is-open', open);
        footer.toggleAttribute('inert', !open);
        document.body.classList.toggle('footer-open', open);
        // Keep the prompt in view if the visitor was at the bottom of the log.
        if (open && window.innerHeight + window.scrollY >= document.body.scrollHeight - 80) {
            setTimeout(function () { window.scrollTo(0, document.body.scrollHeight); }, 400);
        }
    }

    footerToggle.addEventListener('click', function () {
        setFooter(footerToggle.getAttribute('aria-expanded') !== 'true');
    });
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && footer.classList.contains('is-open')) {
            setFooter(false);
            footerToggle.focus();
        }
    });
    setFooter(false);
})(jQuery);
