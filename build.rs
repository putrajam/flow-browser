fn main() {
    println!("cargo:rerun-if-changed=ui");
    let mut res = winresource::WindowsResource::new();
    res.set_icon("ui/assets/icon.ico");
    res.set("ProductName", "Flow Browser").set("FileDescription", "Flow Browser").set("CompanyName", "PUFUTARA");
    res.compile().unwrap();
}
