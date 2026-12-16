package org.fromnextworld.dafeiyu.offline;

import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class FeedText {
    private static final Pattern HANDLE = Pattern.compile(
            "^(?:@|作者[：:]\\s*|昵称[：:]\\s*)([\\p{L}\\p{N}_·.\\-]{1,24})");
    private static final Pattern COMMENT_SHEET = Pattern.compile("[0-9.万千+]+\\s*条评论");
    private static final Pattern ACTION = Pattern.compile(
            "^(?:[0-9.万千＋+]+|(?:点赞|评论|收藏|分享|转发|播放|音量|关注)[0-9.万千＋+\\s]*|查看全文|展开|展开全文|收起|全屏观看|相关推荐|自动连播|打开抖音|推荐|精选|同城|热点|首页|朋友|商城|消息|我|关注|广告|推广|直播|图文|内容由AI生成|听视频)$");
    private FeedText() {}

    static final class Sample {
        final String text;
        final String id;
        final float left;
        final float top;
        final float bottom;
        final boolean selected;
        final boolean editable;

        Sample(String text, String id, float left, float top, float bottom,
               boolean selected, boolean editable) {
            this.text = text;
            this.id = id;
            this.left = left;
            this.top = top;
            this.bottom = bottom;
            this.selected = selected;
            this.editable = editable;
        }
    }

    static final class Visible {
        final String author;
        final String caption;
        final String kind;
        final boolean ad;
        final String playback;

        Visible(String author, String caption, String kind, boolean ad) {
            this(author, caption, kind, ad, "unknown");
        }

        Visible(String author, String caption, String kind, boolean ad, String playback) {
            this.playback = playback;
            this.author = author;
            this.caption = caption;
            this.kind = kind;
            this.ad = ad;
        }
    }

    static Visible read(List<Sample> samples) {
        return read(samples, false);
    }

    static Visible read(List<Sample> samples, boolean shoot) {
        return read(samples, shoot, false);
    }

    static Visible read(List<Sample> samples, boolean shoot, boolean selection) {
        // A public search-result player uses its own structure, including a fixed
        // bottom comment composer; a search results grid has no verified player.
        if (selection) {
            for (Sample s : samples) {
                if ((s.id.endsWith("/et_search_kw") || s.id.endsWith("/back_btn")) && s.top < .15f) {
                    Visible detail = publicDetail(samples);
                    if (detail != null) return detail;
                    break;
                }
            }
        }
        boolean recommended = false;
        boolean alternateTab = false;
        boolean home = false;
        boolean tab = false;
        boolean offFeed = false;
        boolean ad = false;
        String kind = "视频";
        Sample authorSample = null;
        String author = "";
        int authorScore = 0;

        for (Sample sample : samples) {
            String label = normalize(sample.text);
            String nav = label.replaceFirst("[，,· ]+(?:已选中|已选择|当前选中|按钮|标签页)(?:.*)$", "");
            if (sample.editable || (sample.top < .24f && privateHeader(nav))
                    || (sample.selected && sample.top > .78f && privateTab(nav))
                    || (sample.top > .21f && sample.bottom < .7f && COMMENT_SHEET.matcher(label).matches())) {
                offFeed = true;
            }
            if (sample.top > .79f && nav.equals("首页")) home = true;
            if (sample.bottom < .29f && (nav.equals("推荐") || nav.equals("精选")
                    || nav.equals("精选视频") || nav.equals("关注") || nav.equals("同城"))) {
                tab = true;
                if (nav.equals("推荐") || nav.startsWith("精选")) recommended = true;
                else if (sample.selected || label.contains("已选中") || label.contains("当前选中")) alternateTab = true;
            }
            if (!mediaArea(sample)) continue;
            if (label.equals("仅自己可见") || label.equals("仅好友可见") || label.equals("私密作品")) {
                offFeed = true;
            }
            if (label.equals("广告") || label.equals("推广") || label.equals("商业推广")
                    || label.equals("广告·了解详情")) ad = true;
            if (label.equals("直播") || label.equals("直播中")) kind = "直播";
            if (label.equals("图文") || label.equals("图文作品")) kind = "图文";

            Matcher handle = HANDLE.matcher(label);
            int score = handle.find() ? 4 : canonicalAuthorId(sample.id) ? 2 : 0;
            if (score <= authorScore || label.length() > 95 || sample.left > .36f) continue;
            String candidate = score == 4 ? handle.group(1) : label;
            if (selection) {
                // Prefer an entire author node. In a mixed content-description a handle
                // is usable only when the following delimiter ends the complete name.
                if (canonicalAuthorId(sample.id) || (label.startsWith("@") && !label.matches(".*[\\s：:，,].*"))) {
                    candidate = label.replaceFirst("^(?:@|作者[：:]\\s*|昵称[：:]\\s*)", "");
                } else if (score != 4 || (handle.end() < label.length()
                        && !label.substring(handle.end()).matches("^[\\s：:，,].*"))) continue;
                if (candidate.codePointCount(0, candidate.length()) > 24 || candidate.endsWith("…")) continue;
            }
            if (candidate.isEmpty() || ACTION.matcher(candidate).matches()) continue;
            authorScore = score;
            authorSample = sample;
            author = "@" + limit(candidate, 24);
        }

        if (offFeed || !home || !tab) return null;
        if (shoot && (!recommended || alternateTab || ad || !kind.equals("视频") || author.isEmpty())) return null;

        String caption = "";
        float bestScore = 0;
        for (Sample sample : samples) {
            if (!mediaArea(sample) || sample.left > .32f) continue;
            boolean known = canonicalCaptionId(sample.id);
            if (authorSample == null && !known && !ad) continue;
            if (authorSample != null && !known
                    && (sample.top < authorSample.top - .065f
                    || sample.top > authorSample.bottom + .16f)) continue;
            String label = candidateCaption(sample.text);
            if (selection && (label.codePointCount(0, label.length()) > 180 || label.endsWith("…") || label.endsWith("..."))) continue;
            if (label.isEmpty() || (shoot && (label.equals(author) || ("@" + label).equals(author)))) continue;
            float score = known ? 8 : 0;
            if (sample.text.contains("#")) score += 2.8f;
            if (sample.id.contains("desc") || sample.id.contains("caption")) score += 1f;
            if (sample.top > .52f) score += 1f;
            if (authorSample != null) score += 2 - Math.abs(sample.top - authorSample.bottom) * 6;
            score += Math.min(label.length(), 36) * .08f;
            if (score > bestScore) {
                bestScore = score;
                caption = limit(label, 180);
            }
        }

        if (caption.isEmpty() && !ad && kind.equals("视频")) return null;
        if (selection) {
            String playback = "unknown";
            for (Sample s : samples) {
                if (!s.id.endsWith("/qat") || s.top >= .1f || s.bottom <= .75f) continue;
                if (s.text.equals("播放视频，按钮")) playback = "play-action";
                if (s.text.equals("暂停视频，按钮")) playback = "pause-action";
            }
            return new Visible(author, caption, kind, ad, playback);
        }
        return new Visible(author, caption, kind, ad);
    }

    static boolean publicPlayback(List<Sample> samples, Visible identity) {
        if ("pause-action".equals(identity.playback)) return true;
        // Recommended cards need an actual full-height play surface and the author's
        // avatar label. A list containing a name and a description is insufficient.
        boolean playing = false, avatar = false;
        for (Sample sample : samples) {
            String text = normalize(sample.text);
            if (sample.id.endsWith("/qat") && sample.top < .1f && sample.bottom > .75f) {
                if (text.equals("播放视频，按钮")) return false;
                playing |= text.equals("暂停视频，按钮");
            }
            if (sample.id.endsWith("/user_avatar") && sample.left > .65f && sample.top > .20f
                    && sample.top < .84f) {
                if (!identity.author.equals("@" + text) && !identity.author.equals(text)) return false;
                avatar = true;
            }
        }
        return playing && avatar;
    }

    private static Visible publicDetail(List<Sample> samples) {
        String author = "", avatar = "", title = "";
        boolean back = false, controls = false, commentsAction = false, like = false;
        String playback = "unknown";
        for (Sample s : samples) {
            String label = normalize(s.text);
            if (s.editable && !(s.id.endsWith("/eyt") && s.top >= .90f
                    && (label.isEmpty() || label.equals("有什么想法，展开说说")))) return null;
            if (label.equals("仅自己可见") || label.equals("仅好友可见") || label.equals("私密作品")
                    || label.equals("广告") || label.equals("推广") || label.equals("商业推广")
                    || label.equals("图文作品") || label.equals("直播中")
                    || (s.top < .3f && privateHeader(label)) || COMMENT_SHEET.matcher(label).matches()) return null;
            if (s.id.endsWith("/back_btn") && s.top < .12f && label.equals("返回")) back = true;
            if (s.id.endsWith("/wa1") && s.top > .80f && label.equals("进度条")) controls = true;
            if (s.id.endsWith("/qat") && s.top < .1f && s.bottom > .75f) {
                if (label.equals("播放视频，按钮")) playback = "play-action";
                if (label.equals("暂停视频，按钮")) playback = "pause-action";
            }
            if (s.left > .68f && label.contains("评论") && label.endsWith("按钮")) commentsAction = true;
            if (s.left > .68f && (label.startsWith("未点赞") || label.startsWith("已点赞"))) like = true;
            if (s.id.endsWith("/title") && s.left < .35f && s.top > .42f && s.top < .91f && label.startsWith("@")) {
                if (label.length() < 2 || label.codePointCount(0, label.length()) > 25
                        || !author.isEmpty() && !author.equals(label)) return null;
                author = label;
            }
            if (s.id.endsWith("/user_avatar") && s.left > .65f && s.top > .20f && s.top < .84f) {
                if (!avatar.isEmpty() && !avatar.equals(label)) return null;
                avatar = label;
            }
            if (s.id.endsWith("/desc") && s.left < .32f && s.top > .42f && s.top < .93f) {
                if (label.codePointCount(0, label.length()) < 4 || label.codePointCount(0, label.length()) > 180
                        || !title.isEmpty() && !title.equals(label)) return null;
                // A collapsed title is fingerprinted exactly as visibly rendered, including its
                // truncation and expand affordance. Never reconstruct missing words or use a prefix.
                title = label;
            }
        }
        // The timeline control can disappear during playback. The independent social
        // controls, author+avatar corroboration and scoped desc identify the public video.
        if (!back || !(commentsAction && like || controls && (commentsAction || like)) || author.isEmpty()
                || !author.equals("@" + avatar) || title.isEmpty()) return null;
        return new Visible(author, title, "视频", false, playback);
    }

    private static boolean mediaArea(Sample sample) {
        return sample.top >= .38f && sample.top < .90f && sample.left < .7f
                && sample.bottom > sample.top && sample.bottom < .97f;
    }

    private static boolean privateHeader(String text) {
        return text.equals("消息") || text.equals("私信") || text.equals("聊天")
                || text.equals("搜索结果") || text.equals("编辑资料")
                || text.equals("我的作品") || text.equals("个人主页");
    }

    private static boolean privateTab(String text) {
        return text.equals("消息") || text.equals("我") || text.equals("商城") || text.equals("朋友");
    }

    private static boolean canonicalAuthorId(String id) {
        return id.endsWith("/author_name") || id.endsWith("/creator_name")
                || id.endsWith("/nick_name") || id.endsWith("/nickname");
    }

    private static boolean canonicalCaptionId(String id) {
        return id.endsWith("/video_desc") || id.endsWith("/aweme_desc")
                || id.endsWith("/video_caption") || id.endsWith("/content_desc");
    }

    private static String candidateCaption(String text) {
        String line = normalize(text);
        Matcher handle = HANDLE.matcher(line);
        if (handle.find()) line = normalize(line.substring(handle.end()));
        line = line.replaceFirst("^(?:视频文案|视频标题|文案|标题)[：:]\\s*", "");
        line = line.replaceFirst("^(?:(?:查看图文版|查看全文|查看完整版|展开全文)[·：: \\s]*)+", "");
        line = line.replaceFirst("\\s*(?:展开全文|查看全文|收起|展开)$", "");
        if (line.length() < 4 || ACTION.matcher(line).matches()
                || line.contains("发消息") || line.contains("搜索历史")
                || line.contains("输入文字") || line.contains("添加好友")) return "";
        return line;
    }

    static String normalize(String text) {
        return text.replaceAll("[\\p{Cc}\\p{Cf}]+", " ").replaceAll("\\s+", " ").trim();
    }

    static String limit(String text, int max) {
        int length = text.codePointCount(0, text.length());
        return length <= max ? text : text.substring(0, text.offsetByCodePoints(0, max));
    }
}
