import { memo, useState } from "react";
import { getInitials } from "../../../../configs/taskHelpers";

const MemberAvatar = memo(
    ({
        src,
        name,
        sizeClass = "w-7 h-7",
        ringClass = "ring-1 ring-outline-variant/50",
        title,
    }) => {
        const [failedSrc, setFailedSrc] = useState("");
        const showImg = Boolean(src) && failedSrc !== src;

        if (showImg) {
            return (
                <img
                    src={src}
                    alt={name || "Member"}
                    title={title || name}
                    onError={() => setFailedSrc(src)}
                    className={`${sizeClass} rounded-full object-cover ${ringClass} shrink-0`}
                />
            );
        }

        return (
            <div
                title={title || name}
                className={`${sizeClass} rounded-full bg-brand-orange/15 text-brand-orange border border-brand-orange/30 font-mono font-bold text-[10px] flex items-center justify-center ${ringClass} shrink-0`}
            >
                {getInitials(name)}
            </div>
        );
    }
);

MemberAvatar.displayName = "MemberAvatar";

export default MemberAvatar;
