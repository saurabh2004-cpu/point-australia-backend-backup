import multer from 'multer';


//csv uploads
const csvStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, 'public')
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9)
    // cb(null, file.originalname.trim(' ') + '-' + uniqueSuffix)
    cb(null, file.originalname.trim(' '))
  }
})

const upload = multer({
  storage: csvStorage,
  limits: {
    fileSize: 500 * 1024 * 1024 // 500 MB
  }
})

//images upload
const storage = multer.memoryStorage();
const Imageupload = multer({
  storage: storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB per file
  }
});


export { upload, Imageupload };
