"use client";
import React, { useRef, useState, useEffect } from "react";
import { useScroll, useTransform, motion, MotionValue } from "framer-motion";

export interface ContainerScrollProps {
  titleComponent?: string | React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export const ContainerScroll = ({
  titleComponent,
  children,
  className = "",
}: ContainerScrollProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start end", "end end"],
  });
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth <= 768);
    };
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => {
      window.removeEventListener("resize", checkMobile);
    };
  }, []);

  const scaleDimensions = () => {
    return isMobile ? [0.85, 1] : [0.92, 1];
  };

  // 3D Tilt perspective: starts tilted back at 18deg and unfolds smoothly to 0deg (flat)
  const rotate = useTransform(scrollYProgress, [0, 0.75, 1], [18, 0, 0]);
  const scale = useTransform(scrollYProgress, [0, 0.75, 1], [scaleDimensions()[0], 1, 1]);
  const translate = useTransform(scrollYProgress, [0, 0.75, 1], [0, -40, -40]);

  return (
    <div
      className={`min-h-screen flex items-center justify-center relative p-2 sm:p-4 md:p-6 ${className}`}
      ref={containerRef}
    >
      <div
        className={`w-full max-w-7xl mx-auto relative ${titleComponent ? "py-10 md:py-16" : "py-4 md:py-6"}`}
        style={{
          perspective: "1200px",
        }}
      >
        {titleComponent ? <Header translate={translate} titleComponent={titleComponent} /> : null}
        <Card rotate={rotate} scale={scale}>
          {children}
        </Card>
      </div>
    </div>
  );
};

export const Header = ({
  translate,
  titleComponent,
}: {
  translate: MotionValue<number>;
  titleComponent: string | React.ReactNode;
}) => {
  return (
    <motion.div
      style={{
        translateY: translate,
      }}
      className="max-w-4xl mx-auto text-center mb-8 relative z-20"
    >
      {titleComponent}
    </motion.div>
  );
};

export const Card = ({
  rotate,
  scale,
  children,
}: {
  rotate: MotionValue<number>;
  scale: MotionValue<number>;
  children: React.ReactNode;
}) => {
  return (
    <motion.div
      style={{
        rotateX: rotate,
        scale,
        transformOrigin: "top center",
        boxShadow: "8px 8px 0px 0px #000000",
      }}
      className="w-full max-w-7xl mx-auto border-[3px] border-black p-2 sm:p-3 md:p-4 bg-[#f6f4eb] rounded-2xl md:rounded-3xl relative z-10 transition-shadow duration-300"
    >
      <div className="h-full w-full overflow-hidden rounded-xl md:rounded-2xl bg-[#f6f4eb] border-2 border-black text-black">
        {children}
      </div>
    </motion.div>
  );
};

export default ContainerScroll;
